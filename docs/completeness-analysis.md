# Stardust 프로젝트 완성도 분석

작성일: 2026-03-17
분석자: Claude Opus 4.6 Architect Agent

## 요약

Stardust 프로젝트는 21개 패키지와 4개 앱으로 구성된 TypeScript 모노레포입니다.
약 16개 패키지는 프로덕션 수준의 구현과 테스트를 갖추고 있으나,
**5개 패키지의 index.ts가 스텁 상태**이고, **2개 앱이 완전히 비어있으며**,
문서화가 전무한 상태입니다.

## 발견 항목

### CRITICAL (즉시 수정 필요)

#### 1. 스텁 index.ts - 5개 패키지 소스 있으나 export 없음

| 패키지 | index.ts 상태 | 구현된 모듈 수 | 테스트 파일 |
|--------|--------------|--------------|-----------|
| `@stardust/cache` | `// @stardust/cache` | 12개 파일 | 5개 |
| `@stardust/graphql` | `// @stardust/graphql` | 8개 파일 | 4개 |
| `@stardust/metrics` | `// @stardust/metrics` | 12개 파일 | 5개 |
| `@stardust/testing` | `// @stardust/testing` | 10개 파일 | 3개 |
| `@stardust/ui` | `// @stardust/ui` | 35개 파일 | 3개 |

**영향**: 이 패키지에 의존하는 모든 하위 패키지와 앱이 빈 모듈을 받게 됨.
- `@stardust/ratelimit` → `@stardust/cache` 의존
- `apps/web-starter`, `apps/admin-dashboard`, `apps/docs-site` → `@stardust/ui` 의존

#### 2. 2개 앱이 완전 스텁, 1개 엔트리포인트 스텁

| 앱 | 상태 | 소스 파일 |
|----|------|----------|
| `api-starter` | **완전 구현** | 18개 파일 |
| `web-starter` | **엔트리만 스텁** | 16개 파일 (App.tsx, 페이지 등 구현됨) |
| `admin-dashboard` | **빈 스텁** | 1개 파일 |
| `docs-site` | **빈 스텁** | 1개 파일 |

### IMPORTANT (높은 우선순위)

#### 3. 팬텀 의존성
- `@stardust/router` → `@stardust/http` 선언했으나 실제 import 없음
- `apps/web-starter` → `@stardust/ui` 선언했으나 실제 import 없음

#### 4. root tsconfig.json에 앱 참조 누락
4개 앱이 root `tsconfig.json`의 references에 포함되지 않아 `tsc --build` 시 타입체크 대상에서 제외됨.

#### 5. 앱 tsconfig에 __tests__ 제외 누락
패키지는 `src/__tests__`를 exclude하지만, 앱은 하지 않아 일관성 없음.

#### 6. 프로젝트 전체 문서화 부재
- 21개 패키지 중 README.md 0개
- CONTRIBUTING.md, ARCHITECTURE.md 없음

### MODERATE (중간 우선순위)

#### 7. Router 이름 충돌
`@stardust/http`와 `@stardust/router` 모두 `Router` 클래스를 export하여 동시 사용 시 충돌.

#### 8. web-starter가 @stardust/ui 미사용
인라인 스타일만 사용하며, @stardust/ui의 테마 시스템이나 컴포넌트를 전혀 활용하지 않음.

#### 9. S3 드라이버 테스트 부재
`@stardust/storage`의 S3 드라이버(MockS3Client 포함)에 전용 테스트 파일 없음.

### LOW (낮은 우선순위)

#### 10. Vitest 커버리지 설정 부재
turbo.json이 `coverage/**` 출력을 기대하나, 커버리지 프로바이더 미설정.

## 수정 계획

| # | 우선순위 | 항목 | 예상 노력 |
|---|---------|------|----------|
| 1 | CRITICAL | 5개 패키지 index.ts에 re-export 추가 | 낮음 |
| 2 | CRITICAL | web-starter index.ts에 React 렌더링 코드 추가 | 매우 낮음 |
| 3 | IMPORTANT | 앱 tsconfig.json에 __tests__ 제외 추가 | 매우 낮음 |
| 4 | IMPORTANT | root tsconfig.json에 앱 참조 추가 | 매우 낮음 |
| 5 | IMPORTANT | admin-dashboard, docs-site 앱 구현 | 높음 |
| 6 | MODERATE | http 패키지 Router를 SimpleRouter로 리네임 | 낮음 |
| 7 | MODERATE | S3 드라이버 테스트 추가 | 낮음 |

## 근본 원인

프로젝트는 **고급 프로토타입 상태**입니다. 핵심 인프라(16개 패키지)는 프로덕션 품질이지만,
"마지막 마일" 작업(barrel export 연결, 앱 완성, 문서화)이 미완료되었습니다.
소스 모듈은 개별적으로 작성되었으나 barrel-export 연결이 지연된 개발 패턴이 원인입니다.
