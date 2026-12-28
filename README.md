<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/logo-white.svg">
  <img src="assets/logo1_blue.svg" alt="AIV" width="180">
</picture>

<h1>세종대학교 AIV 웹사이트</h1>

<p>
  자율주행 동아리 AIV의 공식 사이트입니다.<br>
  세종대학교에서 진행하는 자율주행 프로젝트와 동아리 소식을 한국어와 영어로 전합니다.
</p>

<p>
  <a href="https://github.com/Sejong-AIV/sejong-aiv.github.io/actions/workflows/pages.yml"><img src="https://github.com/Sejong-AIV/sejong-aiv.github.io/actions/workflows/pages.yml/badge.svg" alt="Deploy"></a>
  <img src="https://img.shields.io/badge/Python-3.12-0c2958?style=flat-square&logo=python&logoColor=white" alt="Python 3.12">
  <img src="https://img.shields.io/badge/Svelte-5-0c2958?style=flat-square&logo=svelte&logoColor=white" alt="Svelte 5">
  <img src="https://img.shields.io/badge/Vite-8-0c2958?style=flat-square&logo=vite&logoColor=white" alt="Vite 8">
  <img src="https://img.shields.io/badge/Milkdown-Crepe-0c2958?style=flat-square" alt="Milkdown Crepe">
  <img src="https://img.shields.io/badge/GitHub%20Pages-hosted-0c2958?style=flat-square&logo=github&logoColor=white" alt="GitHub Pages">
</p>

<p>
  <a href="https://sejong-aiv.github.io/"><b>한국어</b></a>
  &nbsp;·&nbsp;
  <a href="https://sejong-aiv.github.io/en/"><b>English</b></a>
  &nbsp;·&nbsp;
  <a href="docs/관리자-안내.md"><b>관리자 안내</b></a>
  &nbsp;·&nbsp;
  <a href="docs/개발-안내.md"><b>개발 안내</b></a>
</p>

<br>

<img src="docs/readme/home.webp" alt="데스크톱 홈 화면" width="74%">
&nbsp;
<img src="docs/readme/mobile.webp" alt="모바일 홈 화면" width="20%">

</div>

## 홈페이지 운영

[한국어](https://sejong-aiv.github.io/)와 [English](https://sejong-aiv.github.io/en/)에서 동아리 소개, 자율주행 프로젝트, 세미나 자료와 모집 소식을 볼 수 있습니다. 사이트 소스와 사진은 이 공개 저장소에서 관리합니다.

| 작업 | 위치 |
| --- | --- |
| 한국어 글과 사진 | [content/](content/) |
| 영어 글과 사진 | [content/en/](content/en/) |
| 모집·자주 묻는 질문·부원 정보 | [한국어 설정](content/settings/) · [영어 설정](content/en/settings/) |
| 화면 구성과 공통 문구 | [build.py](build.py) · [sitegen/](sitegen/) · [assets/](assets/) |
| 배포 내역과 오류 확인 | [Deploy site](https://github.com/Sejong-AIV/sejong-aiv.github.io/actions/workflows/pages.yml) |

한국어와 영어 글은 따로 발행할 수 있습니다. 두 언어에서 같은 폴더 이름을 쓰면 언어 버튼으로 해당 글을 오갈 수 있습니다. 한쪽 글을 고쳐도 다른 쪽 본문은 그대로 유지됩니다.

> [!IMPORTANT]
> **조직용 편집실은 연결 준비 중입니다.** 지금은 이 저장소의 파일을 수정해 게시합니다. 기존 개인 사이트 편집실에서 저장한 내용은 이 홈페이지에 반영되지 않습니다.

## 글과 사진을 올릴 때

1. 최신 `main`에서 해당 언어의 글과 사진을 수정합니다.
2. 아래 명령으로 화면을 확인하고 테스트와 빌드를 실행합니다.
3. 변경한 파일만 검토해 `main`에 반영합니다. GitHub Actions가 테스트와 빌드를 통과한 `public/`만 GitHub Pages에 배포합니다.
4. **Deploy site**가 성공하면 [홈페이지](https://sejong-aiv.github.io/)에서 바뀐 내용을 확인합니다. 오류가 있으면 해당 실행의 로그를 확인하고 수정합니다.

**공개 전 확인**  저장소에서는 사이트에 표시하지 않은 원본과 커밋 이력도 볼 수 있습니다. 공개에 동의한 자료만 올리고, 사진의 위치 정보와 화면에 찍힌 개인정보를 확인하세요. 지원서, 학번, 개인 연락처, 비밀번호, 토큰, 환경 설정 파일은 올리지 마세요.

## 로컬 미리보기

Python 3.12와 Pillow를 사용합니다. 처음 실행할 때 사진을 변환하므로 시간이 걸릴 수 있습니다.

```powershell
git clone https://github.com/Sejong-AIV/sejong-aiv.github.io.git
cd sejong-aiv.github.io
python -X utf8 -m pip install Pillow
python -X utf8 tools/serve.py
```

[로컬 홈페이지](http://localhost:8000/)에서 확인합니다. [로컬 편집실](http://localhost:8000/admin/)에서 저장하면 PC의 원본 파일이 바뀝니다. 미리보기만 할 때는 저장을 누르지 마세요.

### 배포 전 검사

```powershell
python -X utf8 -m unittest -q test_build
python -X utf8 build.py
```

배포 시에는 [워크플로](.github/workflows/pages.yml)가 `SITE_URL`을 공식 주소로 지정합니다. 이 빌드에서는 편집실 앱과 설정 파일을 제외하고 `/admin/`에 안내 화면만 제공합니다. 설정은 **Settings → Pages → Source → GitHub Actions**입니다.

## 개발 및 인수인계

- [개발 안내](docs/개발-안내.md)에서 사이트 구조, 편집 규칙과 오류 해결 방법을 확인할 수 있습니다.
- [관리자 안내](docs/관리자-안내.md)는 편집실 연결 후 사용할 글·사진 편집 방법을 설명합니다.
- [편집실 소스](admin-src/)는 Svelte 5, Vite 8, Milkdown Crepe를 사용합니다. [GitHub 로그인과 세션 관리](worker/README.md)는 별도로 연결해야 합니다.
- [작업 규칙](AGENTS.md)은 자동화 도구로 수정할 때도 적용합니다.

<br>

<div align="center">
  <sub>© Sejong University AIV · <a href="mailto:sejong.aiv@gmail.com">sejong.aiv@gmail.com</a></sub>
</div>
