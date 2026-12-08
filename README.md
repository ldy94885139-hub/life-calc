# 생활계산소 (calc-site)

바이크 유지비 · 연봉 실수령액 · 퇴직금을 계산하는 정적 웹사이트입니다.
서버·데이터베이스·빌드 도구가 필요 없고, 파일을 그대로 올리면 동작합니다.

## 파일 구성

| 파일 | 역할 |
| --- | --- |
| `index.html` | 메인. 계산기 3종 + 계산 기준 설명 + FAQ |
| `style.css` | 전체 디자인(반응형) |
| `app.js` | 계산 로직과 화면 연결 |
| `about.html` | 사이트 소개(애드센스 심사용 콘텐츠) |
| `privacy.html` | 개인정보처리방침 |
| `robots.txt` | 검색 로봇 안내 |

## GitHub Pages 로 올리기

1. GitHub에 새 저장소를 만듭니다. 이름은 `calc` 처럼 짧게, 공개(Public)로 둡니다.
2. 이 폴더의 파일 전체를 저장소 최상위에 올립니다.
   - 웹 화면에서 **Add file → Upload files** 로 끌어다 놓아도 됩니다.
   - 명령줄을 쓸 경우: `git init && git add . && git commit -m "생활계산소" && git branch -M main && git remote add origin <저장소 주소> && git push -u origin main`
3. 저장소의 **Settings → Pages** 에서 Source를 `Deploy from a branch`, Branch를 `main` / `/(root)` 로 지정합니다.
4. 1~2분 뒤 `https://아이디.github.io/저장소이름/` 에서 열립니다.

## 배포 후 반드시 할 일

- [ ] `about.html`, `privacy.html` 의 **문의 이메일 / 보호책임자** 자리(`contact-placeholder`)를 실제 값으로 채웁니다. 개인 메일 대신 사이트 전용 주소를 만드는 것을 권합니다.
- [ ] `robots.txt` 의 Sitemap 줄 주석을 풀고 실제 주소를 넣습니다.
- [ ] `sitemap.xml` 을 만들었다면 Search Console · 네이버 서치어드바이저에 제출합니다.
- [ ] Google Search Console / 네이버 서치어드바이저에 사이트를 등록합니다.

## 애드센스 붙이기

1. 애드센스에서 사이트를 추가하고 받은 `ca-pub-...` 코드를 `index.html`, `about.html`, `privacy.html` 의 `<head>` 안에 넣습니다.
2. 광고를 넣을 자리는 `index.html` 의 `<div class="ad-slot" data-slot="top|mid|bottom">` 세 곳입니다.
3. 해당 div 안에 애드센스 광고 단위 코드를 붙여 넣고, `style.css` 의 아래 규칙에서 `display: none;` 을 지웁니다.

```css
.ad-slot { display: none; margin: 26px 0; min-height: 100px; }
```

4. `ads.txt` 를 사이트 최상위에 추가합니다(예: `google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0`).

## 요율을 수정할 때

`app.js` 상단에 모여 있습니다.

```js
var RATE = { pension: 0.0475, health: 0.03595, longTerm: 0.1314, employment: 0.009 };
var PENSION_MIN = 410000, PENSION_MAX = 6590000;
var BIKE_INSURANCE = [ ... ];   // 배기량 구간별 참고 보험료
var TAX_BRACKETS = [ ... ];     // 소득세 기본세율
```

세율이나 요율이 바뀌면 `index.html` 의 표와 설명 문장도 함께 고쳐야 합니다.
