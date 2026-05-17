# 実装計画: TanStack Start × Better Auth × Dex (OIDC)

## 0. このドキュメントの位置づけ

本プロジェクトは、TanStack Start で構築した Web アプリに対し、Better Auth の Generic OAuth プラグインを使って Dex (OIDC IdP) でログインするサンプルを作るものである。

本ドキュメントは実装着手前の計画書であり、構成・成果物・手順を確定する。実装完了後は内容を整理して `README.md` に統合する。

ローカル開発専用サンプルとして扱うため、シークレット類も `.env` に直接書いてコミットする (本番運用は想定しない)。

---

## 1. ゴール

- ブラウザで `http://localhost:3000` にアクセスすると、未ログイン時はログインボタンが表示される。
- ボタン押下で Dex のログイン画面に遷移し、静的に登録したユーザー (`admin@example.com` 等) でログインできる。
- ログイン後、TanStack Start 側にコールバックされ、Better Auth がセッションを発行する。
- ログイン済みページではユーザー情報 (email, name) が表示でき、ログアウトもできる。
- 一連の流れがすべて DevContainer 内で完結する (外部 IdP 不要)。

### 非ゴール

- メール / パスワードログイン、ソーシャルログイン (Google など) の追加
- 認可 (ロールベースアクセス制御)
- 本番デプロイ構成

---

## 2. 技術スタック

| レイヤ | 採用 | 補足 |
|---|---|---|
| フレームワーク | TanStack Start (React) | `npm create @tanstack/start` で初期化 |
| 認証ライブラリ | Better Auth + `genericOAuth` プラグイン | OIDC 連携用 |
| Cookie 連携 | `better-auth/tanstack-start` の `tanstackStartCookies` | プラグイン配列の**最後**に置く |
| IdP | Dex (`dexidp/dex`) | DevContainer 内で起動 |
| Dex コネクタ | `staticPasswords` (`local` コネクタ) | 外部 IdP に依存しないローカル動作 |
| DB | PostgreSQL 18 (既存 `db` サービス) | Better Auth 用に専用 DB `auth` を作成 |
| ORM | Drizzle ORM | Better Auth の Drizzle アダプタを使用 |
| Lint / Format | Biome | DevContainer に `biomejs.biome` 拡張が既に入っている前提に合わせる |
| ランタイム | Node.js 24 (DevContainer 既定) | |
| パッケージマネージャ | pnpm (DevContainer 既定) | |

---

## 3. 構成図

```
┌─────────────── DevContainer (network_mode: service:db) ─────────────────┐
│                                                                          │
│   [Browser] ──http://localhost:3000──▶ TanStack Start (app:3000)         │
│       │                                       │                          │
│       │                                       │ Better Auth              │
│       │                                       ├─ /api/auth/*             │
│       │                                       │   (handler)              │
│       │                                       ▼                          │
│       │                                  PostgreSQL (db:5432)            │
│       │                                  DB: auth                        │
│       │                                                                  │
│       └──http://localhost:5556/dex──▶ Dex (dex:5556) ── staticPasswords  │
│                                                                          │
│   Browser ⇄ App: http://localhost:3000                                   │
│   Browser ⇄ Dex: http://localhost:5556/dex                               │
│   App ⇄ Dex (server-side token交換): http://localhost:5556/dex           │
└──────────────────────────────────────────────────────────────────────────┘
```

**重要なネットワーク前提**: 現在の `compose.yaml` は `app` が `network_mode: service:db` となっており、`app` と `db` は `localhost` で同一ネットワーク名前空間を共有している。`dex` サービスを追加する場合、ブラウザと `app` の両方が同じ URL (`http://localhost:5556/dex`) で Dex に到達できるよう、`dex` も `network_mode: service:db` で同居させる方針とする。これにより issuer URL を 1 つに揃えられ、「ブラウザから見える URL ≠ サーバから見える URL」問題 (OIDC でよくある落とし穴) を回避できる。

---

## 4. 成果物 (ファイルレベル)

実装完了時に存在しているべきファイル。

```
.
├── .devcontainer/
│   ├── compose.yaml                          # dex サービスを追加
│   ├── db/docker-entrypoint-initdb.d/
│   │   └── create-test-database.sql          # auth DB の CREATE を追加
│   └── dex/
│       └── config.yaml                       # Dex 設定 (新規)
├── .env                                      # ローカル用設定をコミットして共有
├── biome.json                                # Biome 設定 (lint + format)
├── drizzle.config.ts                         # Drizzle Kit 設定
├── src/
│   ├── routes/
│   │   ├── __root.tsx
│   │   ├── index.tsx                         # 未ログインならログインボタン、済ならユーザー情報
│   │   └── api/
│   │       └── auth/
│   │           └── $.ts                      # Better Auth の API ハンドラ
│   ├── lib/
│   │   ├── auth.ts                           # サーバ側 Better Auth インスタンス
│   │   └── auth-client.ts                    # クライアント側 authClient
│   └── db/
│       ├── index.ts                          # Drizzle クライアント
│       └── schema.ts                         # Better Auth CLI が生成するスキーマ
├── PLAN.md                                   # 本書 (実装完了後に削除し README へ移管)
└── README.md                                 # 実装完了後に最終化
```

---

## 5. 環境変数 (`.env`)

ローカル専用サンプルなので、以下を `.env` に直書きしてコミットする。Dex 側 (`staticClients.secret`) とアプリ側 (`OIDC_CLIENT_SECRET`) は同じ値を使う。

```
# Better Auth
BETTER_AUTH_SECRET=local-dev-secret-do-not-use-in-production-xxxxxxxxxxxxxxxx
BETTER_AUTH_URL=http://localhost:3000

# Database
DATABASE_URL=postgres://db_user:db_password@localhost:5432/auth

# OIDC (Dex)
OIDC_ISSUER=http://localhost:5556/dex
OIDC_CLIENT_ID=tanstack-start-app
OIDC_CLIENT_SECRET=tanstack-start-app-secret
```

- `BETTER_AUTH_SECRET` は実装時に `openssl rand -hex 32` で生成した値で上書きする (ただしリポジトリにコミットする)。
- `.gitignore` から `.env` を外す (TanStack Start の初期テンプレートが `.env` を ignore している場合は除外設定する)。

---

## 6. 実装ステップ

### ステップ 1: TanStack Start プロジェクトの初期化

- ルートで `pnpm create @tanstack/start` を実行 (テンプレートは最小構成)
- `pnpm install`
- `pnpm dev` でデフォルトページが `http://localhost:3000` に出ることを確認

### ステップ 2: PostgreSQL に `auth` DB を追加

- [.devcontainer/db/docker-entrypoint-initdb.d/create-test-database.sql](.devcontainer/db/docker-entrypoint-initdb.d/create-test-database.sql) に `CREATE DATABASE auth;` を追加
- DevContainer をリビルドして反映 (既存ボリュームが残っていると初期化スクリプトは再実行されない点に注意。必要に応じて `postgres-data` ボリュームを削除)

### ステップ 3: Biome のセットアップ

- パッケージ追加: `pnpm add -D @biomejs/biome`
- `pnpm dlx @biomejs/biome init` で [biome.json](biome.json) を生成
- 既存テンプレートに ESLint / Prettier 系の設定が含まれていれば削除して Biome に一本化
- `package.json` の `scripts` に以下を追加:
  - `"lint": "biome lint ."`
  - `"format": "biome format --write ."`
  - `"check": "biome check --write ."` (lint + format をまとめて適用)
- `.vscode/settings.json` を追加し、`editor.defaultFormatter` を `biomejs.biome` に / `editor.formatOnSave` を `true` に設定 (DevContainer 拡張と整合)

### ステップ 4: Drizzle ORM のセットアップ

- パッケージ追加: `pnpm add drizzle-orm pg` / `pnpm add -D drizzle-kit @types/pg`
- [drizzle.config.ts](drizzle.config.ts) を作成し、`DATABASE_URL` を参照させる
- [src/db/index.ts](src/db/index.ts): `node-postgres` ドライバで Drizzle クライアントを初期化

### ステップ 5: Better Auth のインストールと初期設定

- パッケージ追加: `pnpm add better-auth`
- [src/lib/auth.ts](src/lib/auth.ts) を作成:

  ```ts
  import { betterAuth } from "better-auth";
  import { drizzleAdapter } from "better-auth/adapters/drizzle";
  import { genericOAuth } from "better-auth/plugins";
  import { tanstackStartCookies } from "better-auth/tanstack-start";
  import { db } from "~/db";

  export const auth = betterAuth({
    database: drizzleAdapter(db, { provider: "pg" }),
    plugins: [
      genericOAuth({
        config: [
          {
            providerId: "dex",
            clientId: process.env.OIDC_CLIENT_ID!,
            clientSecret: process.env.OIDC_CLIENT_SECRET!,
            discoveryUrl: `${process.env.OIDC_ISSUER}/.well-known/openid-configuration`,
            scopes: ["openid", "email", "profile"],
          },
        ],
      }),
      tanstackStartCookies(), // 配列の最後に置く
    ],
  });
  ```

- [src/lib/auth-client.ts](src/lib/auth-client.ts) を作成:

  ```ts
  import { createAuthClient } from "better-auth/client";
  import { genericOAuthClient } from "better-auth/client/plugins";

  export const authClient = createAuthClient({
    plugins: [genericOAuthClient()],
  });
  ```

### ステップ 6: スキーマ生成とマイグレーション

- Better Auth CLI で Drizzle 用スキーマを生成: `pnpm dlx @better-auth/cli generate`
  - 出力先は [src/db/schema.ts](src/db/schema.ts) を想定
- Drizzle Kit でマイグレーション or push:
  - 単純にいくなら `pnpm dlx drizzle-kit push` で `auth` DB に直接反映
  - 履歴を残すなら `pnpm dlx drizzle-kit generate` + `migrate`

### ステップ 7: API ルートの追加

[src/routes/api/auth/$.ts](src/routes/api/auth/$.ts):

```ts
import { createFileRoute } from "@tanstack/react-router";
import { auth } from "~/lib/auth";

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: async ({ request }) => auth.handler(request),
      POST: async ({ request }) => auth.handler(request),
    },
  },
});
```

### ステップ 8: Dex サービスの追加

[.devcontainer/dex/config.yaml](.devcontainer/dex/config.yaml):

```yaml
issuer: http://localhost:5556/dex

storage:
  type: sqlite3
  config:
    file: /tmp/dex.db

web:
  http: 0.0.0.0:5556

oauth2:
  skipApprovalScreen: true
  passwordConnector: local

staticClients:
  - id: tanstack-start-app
    name: TanStack Start App
    secret: tanstack-start-app-secret
    redirectURIs:
      - http://localhost:3000/api/auth/oauth2/callback/dex

enablePasswordDB: true

staticPasswords:
  - email: admin@example.com
    # bcrypt of "password"
    hash: "$2a$10$2b2cU8CPhOTaGrs1HRQuAueS7JTT5ZHsHSzYiFPm1leZck7Mc8T4W"
    username: admin
    name: Admin User
    userID: "08a8684b-db88-4b73-90a9-3cd1661f5466"
```

[.devcontainer/compose.yaml](.devcontainer/compose.yaml) に追加:

```yaml
  dex:
    image: ghcr.io/dexidp/dex:latest
    network_mode: service:db
    volumes:
      - ./dex/config.yaml:/etc/dex/config.yaml:ro
    command: dex serve /etc/dex/config.yaml
    depends_on:
      - db
```

- `network_mode: service:db` により `app` と同じ localhost 空間で 5556 をリッスンさせる
- リダイレクト URI は `http://localhost:3000/api/auth/oauth2/callback/dex` (Better Auth Generic OAuth のデフォルト)

### ステップ 9: ログイン UI

[src/routes/index.tsx](src/routes/index.tsx):

- 未ログイン: `authClient.signIn.oauth2({ providerId: "dex", callbackURL: "/" })` を呼ぶボタン
- ログイン済: ユーザー情報表示と `authClient.signOut()` のボタン
- セッションはサーバ関数で `auth.api.getSession({ headers })` を呼び、ルートローダー経由で渡す

### ステップ 10: 動作確認

ブラウザで以下を確認:

1. `http://localhost:3000` を開くとログインボタンが見える
2. ボタンを押すと `http://localhost:5556/dex` の Dex ログイン画面に遷移する
3. `admin@example.com` / `password` でログインできる
4. アプリにコールバックされ、ユーザー情報 (email = admin@example.com, name = Admin User) が表示される
5. ログアウトでセッションが消える
6. PostgreSQL の `auth` DB に `user` / `session` / `account` レコードが作られている

---

## 7. リスクと落とし穴

- **issuer URL の不一致**: ブラウザ・サーバの両方から同一の `http://localhost:5556/dex` で到達できるよう `network_mode: service:db` を使う (§3 参照)。これを別ネットワークに分けると、ブラウザは `localhost:5556` で見るのにサーバは `dex:5556` で見る、というズレが発生し OIDC の `iss` 検証で失敗する。
- **リダイレクト URI の表記揺れ**: Dex の `staticClients.redirectURIs` と Better Auth のコールバック URL は完全一致が必要。末尾スラッシュ・大文字小文字も含めて揃える。
- **`tanstackStartCookies()` の配置**: 必ずプラグイン配列の**最後**。順序を間違えると Cookie が正しくセットされない。
- **DevContainer のキャッシュ**: `compose.yaml` の変更後はリビルド (`Dev Containers: Rebuild Container`) が必要。`postgres-data` ボリュームが残ったままだと `create-test-database.sql` が再実行されないので、`auth` DB が無い場合は手動で `CREATE DATABASE auth;` するかボリュームを削除する。
- **Dex の DB 初期化**: SQLite ファイルパスを `/tmp/dex.db` にしているのでコンテナ再起動で消える。サンプル用途では問題ないが、永続化したい場合はボリュームを足す。
- **`.env` のコミット**: ローカルサンプル前提なのでコミットするが、`BETTER_AUTH_SECRET` を「これは本番用ではない」とコメントで明示する。

---

## 8. 完了条件

- §6 ステップ 10 の動作確認 6 項目すべて OK
- `pnpm typecheck` と `pnpm check` (Biome) が通る
- `README.md` に「起動方法」「ログイン用クレデンシャル」「アーキテクチャ概要」を記載
- 本ドキュメント (`PLAN.md`) は完了後削除する (内容は README に移管)

---

## 9. 参考リンク

- [Better Auth: TanStack Start Integration](https://better-auth.com/docs/integrations/tanstack)
- [Better Auth: Generic OAuth Plugin](https://better-auth.com/docs/plugins/generic-oauth)
- [Dex: Getting Started](https://dexidp.io/docs/getting-started/)
- [Dex: examples/config-dev.yaml](https://github.com/dexidp/dex/blob/master/examples/config-dev.yaml)
