/* 생활·바이크 계산기 — 계산 로직
 * 2026년 기준 요율(지방세법·4대보험·소득세법)으로 계산합니다.
 * 모든 계산은 브라우저 안에서만 이루어지며 어떤 값도 서버로 보내지 않습니다.
 */
(function (global) {
  'use strict';

  /* ───────────────────────── 공통 ───────────────────────── */

  var wonFmt = new Intl.NumberFormat('ko-KR');

  function won(n) {
    return wonFmt.format(Math.round(n || 0)) + '원';
  }

  // 만 원 단위 요약 (예: 4,320만 원)
  function manwon(n) {
    var v = Math.round(n || 0);
    if (v >= 100000000) {
      var eok = Math.floor(v / 100000000);
      var rest = Math.round((v % 100000000) / 10000);
      return eok + '억' + (rest > 0 ? ' ' + wonFmt.format(rest) + '만' : '') + ' 원';
    }
    if (v >= 10000) return wonFmt.format(Math.round(v / 10000)) + '만 원';
    return wonFmt.format(v) + '원';
  }

  function num(v, fallback) {
    var n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : (fallback || 0);
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  /* 소득세 기본세율 (소득세법 제55조) — 2026년 */
  var TAX_BRACKETS = [
    { limit: 14000000, rate: 0.06, sub: 0 },
    { limit: 50000000, rate: 0.15, sub: 1260000 },
    { limit: 88000000, rate: 0.24, sub: 5760000 },
    { limit: 150000000, rate: 0.35, sub: 15440000 },
    { limit: 300000000, rate: 0.38, sub: 19940000 },
    { limit: 500000000, rate: 0.40, sub: 25940000 },
    { limit: 1000000000, rate: 0.42, sub: 35940000 },
    { limit: Infinity, rate: 0.45, sub: 65940000 }
  ];

  function basicIncomeTax(base) {
    if (base <= 0) return 0;
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      var b = TAX_BRACKETS[i];
      if (base <= b.limit) return base * b.rate - b.sub;
    }
    return 0;
  }

  /* 근로소득공제 (소득세법 제47조) — 한도 2,000만 원 */
  function earnedIncomeDeduction(gross) {
    var d;
    if (gross <= 5000000) d = gross * 0.7;
    else if (gross <= 15000000) d = 3500000 + (gross - 5000000) * 0.4;
    else if (gross <= 45000000) d = 7500000 + (gross - 15000000) * 0.15;
    else if (gross <= 100000000) d = 12000000 + (gross - 45000000) * 0.05;
    else d = 14750000 + (gross - 100000000) * 0.02;
    return Math.min(d, 20000000);
  }

  /* ───────────────────── ① 이륜차 취득·유지비 ───────────────────── */

  // 2026년 4대보험 근로자 부담률
  var RATE = {
    pension: 0.0475,      // 국민연금 9.5%의 절반
    health: 0.03595,      // 건강보험 7.19%의 절반
    longTerm: 0.1314,     // 장기요양 = 건강보험료의 13.14%
    employment: 0.009     // 고용보험 실업급여 1.8%의 절반
  };
  var PENSION_MIN = 410000;   // 기준소득월액 하한 (2026.7.1~2027.6.30)
  var PENSION_MAX = 6590000;  // 기준소득월액 상한

  // 이륜차 의무보험·종합보험 참고 시세 (가정용, 30대 이상, 2026년 공개 자료 범위의 중앙값)
  var BIKE_INSURANCE = [
    { maxCc: 50, liability: 80000, full: 300000, range: '의무 7만~9만 / 종합 25만~35만' },
    { maxCc: 125, liability: 130000, full: 400000, range: '의무 10만~15만 / 종합 30만~50만' },
    { maxCc: 250, liability: 200000, full: 650000, range: '의무 15만~25만 / 종합 50만~80만' },
    { maxCc: 400, liability: 250000, full: 900000, range: '의무 20만~30만 / 종합 70만~110만' },
    { maxCc: Infinity, liability: 320000, full: 1200000, range: '의무 25만~40만 / 종합 90만~150만' }
  ];

  function bikeInsurancePreset(cc, kind) {
    for (var i = 0; i < BIKE_INSURANCE.length; i++) {
      if (cc <= BIKE_INSURANCE[i].maxCc) {
        return kind === 'full' ? BIKE_INSURANCE[i].full : BIKE_INSURANCE[i].liability;
      }
    }
    return kind === 'full' ? BIKE_INSURANCE[4].full : BIKE_INSURANCE[4].liability;
  }

  function bikeInsuranceRange(cc) {
    for (var i = 0; i < BIKE_INSURANCE.length; i++) {
      if (cc <= BIKE_INSURANCE[i].maxCc) return BIKE_INSURANCE[i].range;
    }
    return BIKE_INSURANCE[4].range;
  }

  /**
   * 이륜차 취득 비용 + 연간 유지비
   * @param {Object} o
   *  price      구입가격(원, 화면에 입력한 금액)
   *  vatIncluded 가격에 부가가치세 포함 여부
   *  marketValue 중고차 시가표준액(원, 없으면 0)
   *  cc, kw      배기량·최고정격출력
   *  business    영업용 여부
   *  insurance   'liability' | 'full'
   *  insuranceCost 연간 보험료(원)
   *  km, fuel, fuelPrice, maintenance
   */
  function calcBike(o) {
    var cc = num(o.cc), kw = num(o.kw);
    var price = num(o.price);
    var base = o.vatIncluded ? price / 1.1 : price;
    base = Math.floor(base);
    var market = num(o.marketValue);
    if (market > base) base = market;

    var small = (cc <= 125) || (kw <= 12);
    var rate = small ? 0.02 : (o.business ? 0.04 : 0.05);

    var acquisitionTax = base <= 500000 ? 0 : Math.round(base * rate);
    var exemptNote = base <= 500000 ? '과세표준 50만 원 이하로 취득세 면제' : '';

    var licenseTax = !small ? 15000 : 0;   // 등록면허세(126cc 이상, 지자체별 차이 있음)
    var plate = 5900;                       // 이륜차 전국번호판
    var stamp = 3000;                       // 수입인지
    var acqTotal = acquisitionTax + licenseTax + plate + stamp;

    var carTax = small ? 0 : 18000;         // 자동차세(125cc 초과, 비영업용 연액)
    var insuranceCost = num(o.insuranceCost, 0);
    var km = num(o.km);
    var fuel = num(o.fuel);
    var fuelPrice = num(o.fuelPrice);
    var fuelCost = (fuel > 0 && km > 0) ? (km / fuel) * fuelPrice : 0;
    var maintenance = num(o.maintenance);

    var annual = carTax + insuranceCost + fuelCost + maintenance;
    var threeYear = acqTotal + annual * 3;

    return {
      taxableBase: base,
      rate: rate,
      smallClass: small,
      acquisitionTax: acquisitionTax,
      exemptNote: exemptNote,
      licenseTax: licenseTax,
      plate: plate,
      stamp: stamp,
      acquisitionTotal: acqTotal,
      carTax: carTax,
      insuranceCost: insuranceCost,
      fuelCost: fuelCost,
      maintenance: maintenance,
      annual: annual,
      annualInsuranceTag: o.insurance === 'full' ? '종합보험' : '의무보험',
      monthly: annual / 12,
      threeYear: threeYear,
      fiveYear: acqTotal + annual * 5
    };
  }

  /* ───────────────────── ② 연봉 실수령액 ───────────────────── */

  function calcSalary(o) {
    var annualGross = num(o.annualGross);            // 세전 연봉(비과세 포함)
    var nonTaxable = num(o.monthlyNonTaxable) * 12;  // 비과세 연액
    var gross = Math.max(0, annualGross - nonTaxable);
    var dependents = Math.max(1, Math.round(num(o.dependents, 1)));  // 본인 포함
    var children = Math.max(0, Math.round(num(o.children, 0)));      // 8~20세 자녀

    // 소득세
    var earnedDeduction = earnedIncomeDeduction(gross);
    var incomeAmount = Math.max(0, gross - earnedDeduction);

    // 4대보험 (월 단위로 계산해 절사한 뒤 12개월)
    var monthGross = gross / 12;
    var pensionBase = clamp(monthGross, PENSION_MIN, PENSION_MAX);
    var pensionM = Math.floor(pensionBase * RATE.pension);
    var healthM = Math.floor(monthGross * RATE.health);
    var longTermM = Math.floor(healthM * RATE.longTerm);
    var employmentM = Math.floor(monthGross * RATE.employment);

    var pension = pensionM * 12;
    var health = healthM * 12;
    var longTerm = longTermM * 12;
    var employment = employmentM * 12;
    var insurance = pension + health + longTerm + employment;

    // 과세표준 — 인적공제 + 연금보험료공제 + 보험료공제(건강·장기요양·고용)
    var personal = 1500000 * dependents;
    var premiumDeduction = health + longTerm + employment;
    var taxBase = Math.max(0, incomeAmount - personal - pension - premiumDeduction);

    var incomeTax = basicIncomeTax(taxBase);

    // 근로소득세액공제 (소득세법 제59조)
    var earnedCredit = incomeTax <= 1300000
      ? incomeTax * 0.55
      : 1300000 * 0.55 + (incomeTax - 1300000) * 0.30;
    var creditLimit;
    if (gross <= 33000000) creditLimit = 740000;
    else if (gross <= 70000000) creditLimit = Math.max(660000, 740000 - (gross - 33000000) * 0.008);
    else if (gross <= 120000000) creditLimit = Math.max(500000, 660000 - (gross - 70000000) * 0.5);
    else creditLimit = Math.max(200000, 500000 - (gross - 120000000) * 0.5);
    earnedCredit = Math.min(earnedCredit, creditLimit);

    // 자녀세액공제 (8세 이상 20세 이하)
    var childCredit = 0;
    if (children === 1) childCredit = 250000;
    else if (children === 2) childCredit = 550000;
    else if (children >= 3) childCredit = 550000 + 400000 * (children - 2);

    var standardCredit = 130000; // 표준세액공제
    var creditTotal = earnedCredit + childCredit + standardCredit;
    var determined = Math.max(0, incomeTax - creditTotal);
    var localTax = determined * 0.1;

    var totalDeduction = insurance + determined + localTax;
    var annualNet = Math.max(0, annualGross - totalDeduction);

    return {
      grossTaxable: gross,
      monthlyGross: annualGross / 12,
      earnedDeduction: earnedDeduction,
      incomeAmount: incomeAmount,
      personalDeduction: personal,
      premiumDeduction: premiumDeduction,
      taxBase: taxBase,
      incomeTax: incomeTax,
      earnedCredit: earnedCredit,
      childCredit: childCredit,
      standardCredit: standardCredit,
      determinedTax: determined,
      localTax: localTax,
      pension: pension,
      health: health,
      longTerm: longTerm,
      employment: employment,
      insurance: insurance,
      totalDeduction: totalDeduction,
      annualNet: annualNet,
      monthlyNet: annualNet / 12,
      monthly: {
        pension: pensionM,
        health: healthM,
        longTerm: longTermM,
        employment: employmentM,
        incomeTax: determined / 12,
        localTax: localTax / 12
      },
      effectiveRate: annualGross > 0 ? totalDeduction / annualGross : 0
    };
  }

  /* ───────────────────── ③ 퇴직금 ───────────────────── */

  function parseDate(s) {
    if (!s) return null;
    var p = String(s).split('-');
    if (p.length !== 3) return null;
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return isNaN(d.getTime()) ? null : d;
  }

  var DAY = 86400000;

  // 근속연수공제 (소득세법 제48조, 2023년 이후 퇴직분)
  function tenureDeduction(years) {
    if (years <= 5) return years * 1000000;
    if (years <= 10) return 5000000 + (years - 5) * 2000000;
    if (years <= 20) return 15000000 + (years - 10) * 2500000;
    return 40000000 + (years - 20) * 3000000;
  }

  // 환산급여공제
  function convertedDeduction(converted) {
    if (converted <= 8000000) return converted;
    if (converted <= 70000000) return 8000000 + (converted - 8000000) * 0.6;
    if (converted <= 100000000) return 45200000 + (converted - 70000000) * 0.55;
    if (converted <= 300000000) return 61700000 + (converted - 100000000) * 0.45;
    return 151700000 + (converted - 300000000) * 0.35;
  }

  function calcSeverance(o) {
    var start = parseDate(o.start), end = parseDate(o.end);
    if (!start || !end || end <= start) {
      return { error: '입사일과 퇴사일을 확인해 주세요. 퇴사일이 입사일보다 뒤여야 합니다.' };
    }

    var days = Math.round((end - start) / DAY);   // 재직일수
    var threeMonthStart = new Date(end.getFullYear(), end.getMonth() - 3, end.getDate());
    var periodDays = Math.round((end - threeMonthStart) / DAY); // 3개월 역일수(보통 89~92일)

    var monthWage = num(o.monthlyWage);
    var threeMonthTotal = num(o.threeMonthTotal);
    if (threeMonthTotal <= 0) threeMonthTotal = monthWage * 3;

    var bonus = num(o.bonus) * (3 / 12);
    var leavePay = num(o.leavePay) * (3 / 12);

    var avgDaily = periodDays > 0 ? (threeMonthTotal + bonus + leavePay) / periodDays : 0;
    var total = avgDaily * 30 * days / 365;

    // 1년 미만은 법정 퇴직금 대상 아님
    var eligible = days >= 365;

    // 퇴직소득세 — 근속연수는 1개월 미만을 1개월로 올려 계산
    var taxYears = Math.max(1, Math.ceil(days / 30.4375) / 12);
    var ded = tenureDeduction(taxYears);
    var converted = Math.max(0, (total - ded) * 12 / taxYears);
    var convertedDed = Math.min(converted, convertedDeduction(converted));
    var taxBase = Math.max(0, converted - convertedDed);
    var tax = basicIncomeTax(taxBase) / 12 * taxYears;
    var localTax = tax * 0.1;

    return {
      days: days,
      periodDays: periodDays,
      threeMonthTotal: threeMonthTotal,
      bonusAdded: bonus,
      leaveAdded: leavePay,
      avgDaily: avgDaily,
      severance: total,
      eligible: eligible,
      taxYears: taxYears,
      tenureDeduction: ded,
      converted: converted,
      convertedDeduction: convertedDed,
      taxBase: taxBase,
      incomeTax: tax,
      localTax: localTax,
      net: Math.max(0, total - tax - localTax)
    };
  }

  var api = {
    won: won,
    manwon: manwon,
    calcBike: calcBike,
    calcSalary: calcSalary,
    calcSeverance: calcSeverance,
    bikeInsurancePreset: bikeInsurancePreset,
    bikeInsuranceRange: bikeInsuranceRange,
    _earnedIncomeDeduction: earnedIncomeDeduction,
    _basicIncomeTax: basicIncomeTax,
    _tenureDeduction: tenureDeduction
  };

  global.Calc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  /* ───────────────────── 화면 연결 ───────────────────── */

  if (typeof document === 'undefined') return;

  document.addEventListener('DOMContentLoaded', function () {
    initBike();
    initSalary();
    initSeverance();
  });

  function $(id) { return document.getElementById(id); }
  function val(id) { var el = $(id); return el ? el.value : ''; }
  function checked(id) { var el = $(id); return !!(el && el.checked); }

  // 금액 입력 아래에 "450만 원" 같은 요약을 붙인다 (원래 안내 문구는 지우지 않음)
  function wireMirror(inputId, mirrorId) {
    var input = $(inputId), mirror = $(mirrorId);
    if (!input || !mirror) return;
    var base = mirror.textContent;
    var update = function () {
      var v = num(input.value);
      mirror.textContent = v > 0 ? '= ' + manwon(v) : base;
    };
    input.addEventListener('input', update);
    update();
  }

  function initBike() {
    var form = $('bike-form');
    if (!form) return;

    wireMirror('bikePrice', 'bikePriceHint');
    wireMirror('bikeMarketValue', 'bikeMarketHint');

    var insTouched = false;
    var insInput = $('bikeInsuranceCost');

    function refreshInsurance(force) {
      var cc = num(val('bikeCc'));
      var kind = val('bikeInsurance') || 'liability';
      if (!insTouched || force) {
        insInput.value = bikeInsurancePreset(cc, kind);
      }
      var hint = $('bikeInsuranceHint');
      if (hint) hint.textContent = '참고 시세 · ' + bikeInsuranceRange(cc) + '원';
    }

    if (insInput) {
      insInput.addEventListener('input', function () { insTouched = true; });
    }

    ['bikeCc', 'bikeInsurance', 'bikeKw'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', function () { refreshInsurance(); });
      if (el) el.addEventListener('change', function () { refreshInsurance(); });
    });
    refreshInsurance(true);

    form.addEventListener('input', function () { render(); });
    form.addEventListener('change', function () { render(); });
    form.addEventListener('submit', function (e) { e.preventDefault(); render(); });

    function render() {
      var cc = num(val('bikeCc'));
      var kw = num(val('bikeKw'));
      var r = calcBike({
        price: val('bikePrice'),
        vatIncluded: checked('bikeVat'),
        marketValue: val('bikeMarketValue'),
        cc: cc,
        kw: kw,
        business: val('bikeUse') === 'business',
        insurance: val('bikeInsurance'),
        insuranceCost: val('bikeInsuranceCost'),
        km: val('bikeKm'),
        fuel: val('bikeFuel'),
        fuelPrice: val('bikeFuelPrice'),
        maintenance: val('bikeMaintenance')
      });

      var ratePct = (r.rate * 100).toFixed(0);
      var rateLabel = r.smallClass
        ? '2% (125cc 이하 또는 12kW 이하)'
        : ratePct + '% (125cc·12kW 초과 ' + (r.rate === 0.04 ? '영업용' : '비영업용') + ')';

      $('bikeRateLabel').textContent = rateLabel;
      $('bikeBaseLabel').textContent = won(r.taxableBase);
      $('bikeAcqTax').textContent = won(r.acquisitionTax);
      $('bikeLicenseTax').textContent = won(r.licenseTax);
      $('bikePlate').textContent = won(r.plate + r.stamp);
      $('bikeAcqTotal').textContent = won(r.acquisitionTotal);
      $('bikeAcqBig').textContent = won(r.acquisitionTotal);

      $('bikeCarTax').textContent = r.carTax ? won(r.carTax) : '면제';
      $('bikeInsLabel').textContent = r.annualInsuranceTag;
      $('bikeInsCost').textContent = won(r.insuranceCost);
      $('bikeFuelCost').textContent = won(r.fuelCost);
      $('bikeMaintCost').textContent = won(r.maintenance);
      $('bikeAnnualTotal').textContent = won(r.annual);
      $('bikeMonthly').textContent = won(r.monthly) + ' / 월';
      $('bikeThreeYear').textContent = won(r.threeYear);
      $('bikeFiveYear').textContent = won(r.fiveYear);
      $('bikeExemptNote').textContent = r.exemptNote;
      $('bikeExemptNote').style.display = r.exemptNote ? 'block' : 'none';
    }

    render();
  }

  function initSalary() {
    var form = $('salary-form');
    if (!form) return;

    wireMirror('salaryGross', 'salaryGrossHint');
    wireMirror('salaryNonTaxable', 'salaryNonTaxableHint');

    form.addEventListener('input', function () { render(); });
    form.addEventListener('change', function () { render(); });
    form.addEventListener('submit', function (e) { e.preventDefault(); render(); });

    function render() {
      var r = calcSalary({
        annualGross: val('salaryGross'),
        monthlyNonTaxable: val('salaryNonTaxable'),
        dependents: val('salaryDependents'),
        children: val('salaryChildren')
      });

      $('salMonthlyNet').textContent = won(r.monthlyNet);
      $('salAnnualNet').textContent = won(r.annualNet);
      $('salMonthlyGross').textContent = won(r.monthlyGross);
      $('salTotalDeduction').textContent = won(r.totalDeduction / 12);
      $('salEffective').textContent = (r.effectiveRate * 100).toFixed(1) + '%';

      $('salPension').textContent = won(r.monthly.pension);
      $('salHealth').textContent = won(r.monthly.health);
      $('salLongTerm').textContent = won(r.monthly.longTerm);
      $('salEmployment').textContent = won(r.monthly.employment);
      $('salIncomeTax').textContent = won(r.monthly.incomeTax);
      $('salLocalTax').textContent = won(r.monthly.localTax);
      $('salInsuranceSum').textContent = won(r.insurance / 12);

      $('salTaxBase').textContent = won(r.taxBase);
      $('salIncomeTaxYear').textContent = won(r.determinedTax);
      $('salNationalTax').textContent = won(r.incomeTax);
      $('salCredit').textContent = won(r.earnedCredit + r.childCredit + r.standardCredit);
      $('salDeductionDetail').textContent = won(r.earnedDeduction);
    }

    render();
  }

  function initSeverance() {
    var form = $('severance-form');
    if (!form) return;

    wireMirror('sevMonthWage', 'sevMonthWageHint');
    wireMirror('sevBonus', 'sevBonusHint');

    form.addEventListener('input', function () { render(); });
    form.addEventListener('change', function () { render(); });
    form.addEventListener('submit', function (e) { e.preventDefault(); render(); });

    // 오늘 날짜를 퇴사일 기본값으로
    var endEl = $('sevEnd');
    if (endEl && !endEl.value) {
      var t = new Date();
      endEl.value = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    }

    function render() {
      var r = calcSeverance({
        start: val('sevStart'),
        end: val('sevEnd'),
        monthlyWage: val('sevMonthWage'),
        threeMonthTotal: val('sevThreeMonthTotal'),
        bonus: val('sevBonus'),
        leavePay: val('sevLeavePay')
      });

      var warn = $('sevWarn');
      if (r.error) {
        warn.textContent = r.error;
        warn.style.display = 'block';
        $('sevTotalBig').textContent = '-';
        return;
      }
      warn.style.display = r.eligible ? 'none' : 'block';
      if (!r.eligible) {
        warn.textContent = '재직기간이 1년 미만이라 법정 퇴직금 지급 대상이 아닙니다. 아래 금액은 참고용 계산입니다.';
      } else {
        warn.textContent = '';
      }

      $('sevTotalBig').textContent = won(r.severance);
      $('sevTotalBig2').textContent = won(r.severance);
      $('sevDays').textContent = wonFmt.format(r.days) + '일';
      $('sevYears').textContent = (r.days / 365).toFixed(2) + '년';
      $('sevAvgDaily').textContent = won(r.avgDaily);
      $('sevPeriodDays').textContent = r.periodDays + '일';
      $('sevThreeMonth').textContent = won(r.threeMonthTotal);
      $('sevBonusAdded').textContent = won(r.bonusAdded + r.leaveAdded);
      $('sevTax').textContent = won(r.incomeTax + r.localTax);
      $('sevNet').textContent = won(r.net);
      $('sevTaxYears').textContent = r.taxYears.toFixed(2) + '년';
      $('sevTenureDed').textContent = won(r.tenureDeduction);
      $('sevConverted').textContent = won(r.converted);
      $('sevConvertedDed').textContent = won(r.convertedDeduction);
      $('sevTaxBase').textContent = won(r.taxBase);
    }

    render();
  }
})(typeof window !== 'undefined' ? window : globalThis);
