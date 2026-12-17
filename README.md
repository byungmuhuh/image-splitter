# 이미지 분할기 (Windows / Android)

이미지를 1×2 … 4×4 (총 15가지) 배열로 자동 분할하고, 조각 해상도를 지정하면 **Real-ESRGAN** 으로 자동 업스케일합니다.

## 기능
- 이미지 선택 → 원본 크기 자동 측정, 배열 선택 시 조각당 크기 표시 (배열 표기: **가로칸 × 세로칸**)
- 조각 해상도: 숫자 입력 또는 ▲▼ (원본 조각 기준 10% 단위). 값이 즉시 표시됨
- 목표가 원본 조각보다 크면 **AI 업스케일 자동 적용** (×4 모델 → 정확한 목표 크기로 리샘플, 필요 시 2단계)
- 분할 결과 미리보기 → **ZIP 전체 저장** / 이미지 **우클릭(모바일은 길게 누르기) → 다른 이름으로 저장** (PNG/JPG)
- 저장 창에서 원하는 폴더로 이동·새 폴더 만들기 가능 (Windows 저장 대화상자 / Android 시스템 파일 선택창)
- 완전 오프라인: 모델(`models/realesr-general-x4v3.onnx`, 4.8MB)이 앱에 포함됨

## 업스케일 엔진
[xinntao/Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) `realesr-general-x4v3` (BSD-3, 사진/일러스트 범용, 모바일에서도 돌아가는 경량 모델)을
ONNX 로 변환(`tools/export_onnx.py`)해 onnxruntime-web(WASM)로 타일 단위 실행합니다.

## 빌드
```bash
npm install
npm run web          # 브라우저에서 테스트 (http://localhost:8080)
npm run win          # Windows(Electron) 개발 실행
npm run win:build    # Windows 설치/포터블 exe  → dist/
npm run android:sync && cd android && ./gradlew assembleDebug   # APK → android/app/build/outputs/apk/debug/
```
GitHub 에 올리면 `.github/workflows/build.yml` 이 Windows exe 와 Android APK 를 자동 빌드해 Actions 의 Artifacts 로 제공합니다.
