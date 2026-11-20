# 문단 서식의 쪽 나눔

HWP는 문단 헤더의 모양 ID와 문단 모양 속성의 비트 19를 연결한다. 읽을 수 없는 개별 모양도 배열 순번을 유지한다. HWPX는 paraPrIDRef가 가리키는 breakSetting의 XML 불리언을 읽는다. 두 형식은 DocumentModel.breaks에서 이 값과 직접 지정한 쪽 나눔을 합친 뒤 기존 페이지 분할기를 사용한다.

브라우저에서 index.html을 열어 사용할 수 있다. 개발 검증은 Node 22에서 다음과 같이 실행한다.

```sh
npm install --no-package-lock
BROWSER_CHANNEL=chrome npm run test:document
```

대상은 본문 문단이다. 문단 보호, 다음 문단과 함께, 다단 배치는 각각 별도 기능이다. [한컴 사용 안내](https://help.hancom.com/hoffice/multi/ko_kr/hwp/format/paragraph/paragraph%28break%29.htm)
