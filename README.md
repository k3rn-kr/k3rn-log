# k3rn

[Shirone](https://github.com/LyraVoid/Shirone) 테마와 Astro로 만든 한국어 개인 블로그입니다. Node.js 서버가 MongoDB에 저장한 글과 프로필을 표시합니다. 관리 화면에서 저장하면 별도 빌드 없이 반영됩니다.

[Android 앱 소스와 빌드 안내](mobile/README.md)

## 처음 실행하기

이 PC에서 MongoDB를 실행한 뒤 프로젝트 폴더에서 PowerShell을 엽니다. 기본 연결 주소는 `mongodb://127.0.0.1:27017`이고 데이터베이스 이름은 `k3rn_blog`입니다. 다른 서버를 쓰려면 이전할 때와 실행할 때 모두 환경 변수 `K3RN_MONGODB_URI`에 같은 연결 주소를 지정하세요.

```powershell
npm.cmd ci --include=optional
npm.cmd run build
npm.cmd run migrate
npm.cmd start
```

`npm.cmd run migrate`는 처음 한 번만 실행합니다. 기존 회원, 댓글, 프로필, 소개 글, 게시글과 휴지통을 MongoDB로 가져옵니다. 이전을 마친 데이터베이스에서는 이 명령을 다시 실행해도 기존 데이터를 유지합니다.

다음부터는 MongoDB가 실행 중인 상태에서 `npm.cmd start`만 실행하세요. [로컬 블로그](http://127.0.0.1:4321/)에서 확인하고, 서버를 종료할 때는 실행한 창에서 `Ctrl+C`를 누르세요.

## 관리자 설정과 글쓰기

1. 처음 설정하는 경우 이 PC에서 [관리자 최초 설정](http://127.0.0.1:4323/)을 열고 `k3rn` 계정의 비밀번호를 12~128자로 지정합니다. 설정이 끝나면 4323 포트가 닫힙니다. 이미 설정한 계정은 기존 비밀번호로 로그인하세요.
2. 블로그에 로그인한 뒤 계정 메뉴에서 [블로그 관리](http://127.0.0.1:4321/manage/)를 엽니다. 공개 주소와 로컬 주소에서는 각각 로그인해야 합니다.
3. [새 글 쓰기](http://127.0.0.1:4321/manage/#write-post)에서 제목과 마크다운 본문을 작성하고 미리보기로 확인합니다. **임시 저장**한 글은 관리자만 볼 수 있습니다. **발행**하면 글 목록, 검색, RSS·Atom과 사이트맵이 함께 갱신됩니다.
4. **글 관리**에서 저장한 글을 수정하거나 휴지통으로 옮깁니다. **휴지통**에서 복원하면 기존 글 주소와 댓글도 돌아옵니다.
5. **프로필**에서 사진, 이름, 한 줄 소개를 바꿉니다. **SNS 및 웹사이트**에서 Spotify, Instagram, GitHub, Discord, YouTube, X 등의 공개 HTTPS 주소를 최대 8개까지 추가할 수 있습니다. **내 소개**에서는 소개 페이지를 마크다운으로 편집합니다.

웹과 Android 앱에서 글을 작성하거나 수정할 때 **카테고리**를 선택합니다. 기본 분류는 개발, 일상, 노트입니다. 새 이름은 **직접 입력**으로 추가하고 임시 저장하거나 발행하세요. 글, 초안, 휴지통에 쓰인 이름은 다음 글에서도 선택할 수 있습니다. 분류를 해제하려면 **미분류**를 선택하세요.

## 회원과 댓글

방문자는 상단 계정 메뉴나 글 아래에서 가입할 수 있습니다. 글마다 최근 댓글 100개를 공개합니다. 작성자와 관리자가 댓글을 삭제할 수 있습니다. 개별 삭제한 댓글은 복원할 수 없습니다.

## 데이터와 백업

이전 후 운영 데이터는 MongoDB에 저장됩니다. 새 글과 프로필 변경 내용도 MongoDB에만 저장됩니다. 기존 `.blog-data/community.sqlite`, `.blog-trash/`의 글, `shirones/content/`의 글과 소개, `shirones/profile.json`은 이전 당시의 원본으로 보관하세요. 이 파일을 편집해도 운영 중인 글과 프로필은 바뀌지 않습니다.

백업할 때는 MongoDB의 `k3rn_blog` 데이터베이스와 [이미지](public/images), [테마 설정](shirones/config)을 함께 보관하세요.

## 테마 변경과 테스트

[사이트 설정](shirones/config/siteConfig.ts), [상단 메뉴](shirones/config/navBarConfig.ts), [사이드바](shirones/config/sidebarConfig.ts) 등 테마 파일을 바꿨다면 블로그 서버를 종료한 뒤 다시 빌드합니다.

```powershell
npm.cmd run check
npm.cmd run build
npm.cmd start
```

`npm.cmd test`를 실행하려면 로컬 MongoDB가 `127.0.0.1:27017`에서 실행 중이어야 합니다.

## Cloudflare Tunnel

[공개 블로그](https://k3rn.c01.kr/)의 터널은 `http://127.0.0.1:4321`에만 연결하세요. 관리자 최초 설정 포트와 MongoDB 포트는 공개하지 마세요. 외부에서 접속하려면 이 PC에서 MongoDB, 블로그 서버, cloudflared가 모두 실행 중이어야 합니다.

[테마 라이선스](LICENSE-Shirone.txt) · [그림 제작 기록](docs/image-prompts.txt)
