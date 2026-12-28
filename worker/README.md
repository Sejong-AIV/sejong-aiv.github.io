# AIV 편집실 운영 안내

[홈페이지 편집실](https://sejong-aiv.github.io/admin/)에서 **Google로 로그인**을 누릅니다. 연결 전에는 안내 화면만 나옵니다.

## 운영진이 바뀔 때

Cloudflare Zero Trust의 **Access → Applications**에서 동아리 편집실을 열고 연결된 **Allow** 정책의 **Include → Emails** 목록을 관리합니다. 등록한 사람은 모두 한국어·영어 글과 사진을 작성하고 수정·삭제할 수 있습니다. 부원에게 GitHub나 Cloudflare 관리 권한을 줄 필요가 없습니다.

- **추가**할 때는 본인이 Google 로그인에 사용하는 이메일 주소를 확인해 목록에 넣고 저장합니다. 새 시크릿 창에서 입장을 확인합니다.
- **회수**할 때는 주소를 지우고 저장한 뒤 Cloudflare에서 해당 사용자의 활성 Access 세션도 취소합니다. 열어 둔 창의 재접속과 새 로그인이 모두 거절되는지 확인합니다. 명단 변경만으로 열린 세션이 곧바로 종료된다고 가정하지 마세요. 회수 전에 미게시 원고를 인계받습니다.
- **담당자 교체** 전에 다음 담당자가 정책을 수정하고 세션을 취소할 수 있는지 확인합니다. 관리 계정 비밀번호를 공유하지 마세요. GitHub 저장소와 Cloudflare 설정 자체를 변경할 권한은 별도로 인계합니다.

## PC에서 연습

Node.js 24, Python 3.12와 Pillow를 준비합니다. 저장소 루트에서 시작합니다.

```powershell
cd worker
npm ci
npm test
npm run build
npm run practice
```

[연습용 편집실](http://127.0.0.1:8792/admin/)에서 가상 계정을 고릅니다. 로그인·게시에는 실제 계정이나 인증 키가 필요 없습니다. 게시 결과는 저장소 옆 `aiv-google-lab-8792` 폴더에만 남습니다. 서버를 다시 열면 그 복사본을 계속 씁니다. `tools/serve.py`에서 **이 PC에서 편집**으로 저장하면 원본이 바뀌므로 구분하세요.

자동 작성·수정·삭제 검사는 `worker`에서 `node local.mjs 8793`을 띄운 뒤 다른 터미널의 같은 폴더에서 `node practice-check.mjs`를 실행합니다. 이 검사는 8793 전용입니다. 모의 인증과 게시 검사는 실제 Google 계정, Cloudflare 정책 또는 조직의 설치 권한을 확인하지 못합니다.

## 최초 연결

공식 홈페이지와 편집실은 따로 배포합니다. 조직용 Worker 이름은 `aiv-club-editor`입니다. 개인 사이트의 Worker, D1, GitHub 앱은 유지합니다.

1. **게시 연결**을 먼저 확인합니다. 조직 정책상 설치 가능한 전용 GitHub App을 `Sejong-AIV/sejong-aiv.github.io` 한 곳에만 **Only select repositories**로 설치합니다. 저장소 권한은 Contents 읽기·쓰기와 기본 Metadata 읽기만 필요합니다. 조직 권한, 사용자 OAuth, Webhook은 필요 없습니다. 설치 승인 요청이 표시되면 조직 소유자의 승인이 필요합니다. 앱의 `main` 게시가 저장소 규칙에 맞는지도 확인합니다. 설정 권한이 없으면 여기서 운영 연결을 보류합니다.
2. **새 Worker**를 준비합니다. `admin-src`에서 `npm ci`, `npm test`, `npm run build`를 실행한 뒤 `worker`에서 `npm ci`, `npm test`, `npm run build`를 실행합니다. 마지막 명령은 배포하지 않는 검사입니다. 실제 배포 승인을 받은 뒤에만 동아리 Cloudflare 계정에서 대상 이름을 확인하고 `worker`에서 `npm run deploy`를 실행합니다. 설정이 없으면 편집실 요청은 503으로 거절됩니다.
3. **Google 로그인**을 동아리 관리 Google Cloud 프로젝트와 Cloudflare Zero Trust에서 연결합니다. Google의 웹 애플리케이션 OAuth 클라이언트에 Cloudflare가 안내하는 리디렉션 주소를 정확히 등록합니다. 기본 프로필과 이메일 확인에 필요한 범위만 사용합니다. Google의 클라이언트 비밀 값은 Cloudflare의 Google 로그인 설정에만 넣습니다. 테스트 사용자 제한과 앱 공개 상태를 확인합니다.
4. **Worker 전체**를 Cloudflare Access로 보호합니다. Workers & Pages에서 해당 Worker의 Access를 열어 운영과 미리보기 모두에 적용합니다. 로그인 수단은 Google 하나만 선택하고 즉시 해당 로그인으로 이동하도록 설정합니다. 이 편집실 전용 Allow 정책 한 개에 정확한 이메일 주소만 등록합니다. 자동 생성된 계정 전체 허용, 도메인 전체 허용, Everyone, Bypass, 별도 로그인 수단은 제거합니다. 앱 세션은 8시간을 권장하며 팀의 전역 세션과 재인증 설정도 확인합니다.
5. **Worker 설정**을 아래 표대로 등록합니다. 메일 목록을 코드나 GitHub에 복사하지 않습니다. `wrangler.jsonc`에 값이 없는 설정은 재배포 시 유지되도록 Worker의 암호화된 Secret으로 등록합니다. Google 인증은 Access가 담당하며 Worker에 Google 비밀 값이나 부원용 GitHub 토큰, D1이 필요하지 않습니다.
6. **실제 연결 확인** 후에만 공개 주소를 엽니다. Worker의 `/admin/`에서 등록·미등록 계정, 로그아웃, 권한 회수, 두 언어의 미리보기를 확인합니다. 기존 초안은 새 주소로 옮겨지지 않습니다. 첫 실제 게시는 동의를 받은 콘텐츠로 진행하고 커밋 및 Pages 배포 결과까지 확인합니다.
7. **홈페이지 연결**은 저장소 Settings → Secrets and variables → Actions → Variables에서 `EDITOR_ORIGIN`을 Worker와 같은 값으로 설정하고 **Deploy site**를 새로 실행합니다. 변수 설정만으로는 재배포되지 않습니다. 공개 `/admin/`에는 로그인 링크와 아이콘만 들어갑니다. 로그인 화면에서 비밀번호나 토큰을 직접 받지 않습니다.

| Worker 설정 | 값 |
| --- | --- |
| `EDITOR_ORIGIN` | 운영 Worker의 HTTPS 주소. 경로와 끝 슬래시 제외 |
| `ACCESS_ISSUER` | `https://<팀 이름>.cloudflareaccess.com` |
| `ACCESS_AUD` | 편집실 Access 애플리케이션의 AUD 값. 소문자 16진수 64자리 |
| `GITHUB_CLIENT_ID` | 게시용 GitHub App의 Client ID |
| `GITHUB_PRIVATE_KEY` | GitHub App 서명용 PKCS#8 PEM 비밀 키. Worker Secret에만 등록 |
| `OWNER_ID`, `REPOSITORY_ID`, `INSTALLATION_ID` | 조직, 저장소, 앱 설치의 숫자 ID를 각각 등록 |

GitHub가 발급한 RSA 키를 변환해야 한다면 저장소 밖의 보호된 경로에서 처리합니다. 예를 들어 OpenSSL이 설치된 환경에서 `openssl pkcs8 -topk8 -nocrypt -in <키파일> | npx wrangler secret put GITHUB_PRIVATE_KEY`로 변환 결과를 직접 전달할 수 있습니다. 키를 채팅·공개 저장소·로그에 남기지 않습니다. 로그인 버튼의 G 로고는 [Google 제공 이미지](https://developers.google.com/static/identity/images/g-logo.png)를 사용합니다.

## 동작과 점검

- Access에서 명단을 확인합니다. Worker는 매 요청마다 Access 서명, 발급자, 대상 앱, 사용자와 만료를 확인합니다. 따라서 다른 허용 정책을 추가하면 편집자가 늘어날 수 있습니다. 퇴임자와 미등록 계정으로 꼭 확인하세요.
- 편집실은 로그인한 사람의 이메일을 화면에 표시합니다. 초안은 브라우저에 계정과 언어별로 저장합니다. 로그아웃으로 Google 계정 자체나 기기에 남은 초안까지 삭제되지는 않습니다.
- 본문과 사진은 공개 저장소의 커밋 기준으로 읽습니다. Worker가 게시용 앱으로 저장소 한 곳의 단기 토큰을 발급받습니다. 허용된 콘텐츠 경로만 `main`에 보냅니다. 로그인 이메일은 커밋 작성자 정보로 전달하지 않습니다. GitHub에서는 앱의 게시로 기록됩니다.
- 오류가 나면 최근 커밋과 Actions를 먼저 확인합니다. 401·403은 Access 정책, 로그인 계정, 세션, 앱 AUD 및 주소를 확인합니다. 503은 필수 설정, 502는 앱 설치와 공개 저장소 연결 등을 확인합니다. 쿠키와 인증 헤더를 공유하지 않습니다.
- 긴급 중지 시 먼저 Access에서 편집실 접근을 차단하고 활성 세션을 취소합니다. 필요하면 게시용 앱 설치를 일시 중지합니다. `EDITOR_ORIGIN`을 GitHub 변수에서 제거하고 홈페이지를 다시 배포하면 안내 화면으로 돌아갑니다. 링크를 숨기는 것만으로 직접 접속을 막을 수 없습니다.
- 편집실을 수정할 때는 `admin-src`를 다시 빌드해 `admin/`에 반영하고 Worker도 다시 배포해야 합니다. Pages 배포만으로 Worker는 바뀌지 않습니다.

[Google 연동](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/google/) · [Worker 보호](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [접근 정책](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/) · [세션 관리](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/) · [앱 설치](https://docs.github.com/en/apps/using-github-apps/installing-a-github-app-from-a-third-party) · [설치 토큰](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)
