# IB 작업대

IB 실무 문서 작성, 질의 대응, 숫자 검증, CF와 LTV 계산을 한 곳에서 처리하는 웹사이트입니다. 서버 없이 정적 파일만으로 동작합니다.

## 사용
- 계산(CF, LTV, 영업일), 표기 점검, Word/Excel 불러오기와 내려받기는 바로 사용할 수 있습니다.
- 문서 초안, 질의 회신, 숫자 추출은 설정에서 본인의 Claude API 키를 입력해야 합니다. 사용료는 키 소유자에게 청구됩니다.

- DART 재무제표 불러오기는 Cloudflare로 배포한 주소에서만 쓸 수 있고, 본인의 OpenDART 인증키가 필요합니다.

## 자료 처리
- DART 인증키와 조회 조건은 이 사이트의 중계 기능(functions/api/dart.js)을 거쳐 DART로 전달되며, 중계 과정에서 저장하거나 기록하지 않습니다.
- 딜, 문서, 질의, CF는 접속한 브라우저에만 저장됩니다. 운영자에게 전송되는 자료는 없습니다.
- 문서 작성 기능을 실행하면 입력한 자료가 Anthropic의 Claude API로 전송됩니다.
- 대외비 자료는 소속 회사의 정보보호 규정을 확인한 뒤 입력하십시오.

## 배포
이 폴더를 그대로 올리면 됩니다. 빌드 과정은 없습니다.

- GitHub Pages: 저장소에 파일을 올리고 Settings > Pages에서 main 브랜치의 / (root)를 선택
- Cloudflare Workers (DART 기능 포함): 저장소를 연결하고 빌드 명령은 비움, 배포 명령은 npx wrangler deploy
- Vercel, Netlify: 폴더를 새 프로젝트로 업로드 (DART 기능 제외)

`index.html`을 더블클릭해 여는 방식(file://)은 지원하지 않습니다.

lib 폴더의 docx, exceljs, mammoth, SheetJS, pdf.js는 각 프로젝트의 오픈소스 라이선스를 따릅니다.
