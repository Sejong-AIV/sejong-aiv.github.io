<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/logo-white.svg">
    <img src="assets/logo1_blue.svg" alt="AIV" width="132">
  </picture>

  <p>세종대학교 자율주행 동아리 AIV 공식 홈페이지</p>

  <a href="https://sejong-aiv.github.io/">한국어</a> · <a href="https://sejong-aiv.github.io/en/">English</a>
</div>

## 글과 사진 수정

[한국어](content/)와 [영어](content/en/) 콘텐츠는 따로 관리합니다. [편집실](https://sejong-aiv.github.io/admin/)은 등록된 Google 계정으로 이용합니다. 연결 전에는 저장소에서 직접 수정합니다.

## 로컬 미리보기

Python 3.12 환경에서 아래 명령을 실행한 뒤 [localhost:8000](http://localhost:8000/)을 엽니다.

```sh
python -X utf8 -m pip install Pillow
python -X utf8 tools/serve.py
```

[개발 안내](docs/개발-안내.md) · [관리자 안내](docs/관리자-안내.md) · [배포 내역](https://github.com/Sejong-AIV/sejong-aiv.github.io/actions/workflows/pages.yml)
