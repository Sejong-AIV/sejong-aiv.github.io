<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/logo-white.svg">
  <img src="assets/logo1_blue.svg" alt="AIV" width="150">
</picture>

<h1>세종대학교 AIV 웹사이트</h1>

<p>
  <a href="https://github.com/Sejong-AIV/sejong-aiv.github.io/actions/workflows/pages.yml"><img src="https://github.com/Sejong-AIV/sejong-aiv.github.io/actions/workflows/pages.yml/badge.svg" alt="홈페이지 배포 상태"></a>
  <img src="https://img.shields.io/badge/Python-3.12-0c2958?style=flat-square&amp;logo=python&amp;logoColor=white" alt="Python 3.12">
  <img src="https://img.shields.io/badge/Svelte-5-0c2958?style=flat-square&amp;logo=svelte&amp;logoColor=white" alt="Svelte 5">
  <img src="https://img.shields.io/badge/Vite-8-0c2958?style=flat-square&amp;logo=vite&amp;logoColor=white" alt="Vite 8">
  <img src="https://img.shields.io/badge/Milkdown-Crepe-0c2958?style=flat-square" alt="Milkdown Crepe">
  <img src="https://img.shields.io/badge/GitHub%20Pages-hosted-0c2958?style=flat-square&amp;logo=github&amp;logoColor=white" alt="GitHub Pages">
</p>

<p>
  <a href="https://sejong-aiv.github.io/"><b>한국어</b></a>
  &nbsp;·&nbsp;
  <a href="https://sejong-aiv.github.io/en/"><b>English</b></a>
  &nbsp;·&nbsp;
  <a href="https://sejong-aiv.github.io/projects.html"><b>프로젝트</b></a>
  &nbsp;·&nbsp;
  <a href="https://sejong-aiv.github.io/recruit.html"><b>모집 안내</b></a>
</p>

<br>

<img src="docs/readme/home-desktop.jpg" alt="AIV 홈페이지 PC 화면. 교내에서 야간 주행을 준비하는 부원들" width="72%">
&nbsp;
<img src="docs/readme/home-mobile.jpg" alt="AIV 홈페이지 모바일 화면. 자율주행 차량을 점검하는 부원들" width="21%">

</div>

## 소개

세종대학교 자율주행 동아리 AIV의 프로젝트와 대회 참가 기록, 세미나 자료, 모집 소식을 모았습니다.

- [한국어](content/)와 [영어](content/en/) 원고는 따로 관리합니다. 글은 Markdown으로, 부원 명단과 연혁은 JSON으로 작성합니다.
- `main`에 변경 사항을 올리면 GitHub Actions가 테스트와 빌드를 거쳐 GitHub Pages에 배포합니다.
- 글과 사진을 수정하는 **편집실**은 구현했지만, 운영진의 접근 권한을 확인하는 기능은 아직 없습니다.

## 기술 스택

| 구분 | 사용 기술 |
| --- | --- |
| 사이트 생성 | Python 3.12, Pillow |
| 화면 | HTML, CSS, JavaScript, Pretendard |
| 편집실 | Svelte 5, Vite 8 |
| 글 편집기 | Milkdown Crepe, ProseMirror |
| 배포 | GitHub Actions, GitHub Pages |

## 문서

- [개발 안내](docs/개발-안내.md) · 개발 환경, 테스트 및 배포 방법
- [관리자 안내](docs/관리자-안내.md) · 글 작성과 사진 배치 방법
- [AGENTS.md](AGENTS.md) · AI 코딩 도구를 위한 작업 지침

<div align="center">
  <sub>© Sejong University AIV · <a href="mailto:sejong.aiv@gmail.com">sejong.aiv@gmail.com</a></sub>
</div>
