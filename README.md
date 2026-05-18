# tanstack-start-oidc-sample

[TanStack Start](https://tanstack.com/start) + [Better Auth](https://better-auth.com/) + [Dex](https://dexidp.io/) で、OIDC ログインを行うサンプルアプリ。

ローカル開発専用のサンプルとして作っており、シークレットを含む `.env` もリポジトリにコミットしている。本番運用は想定していない。

## スタック

| レイヤ | 採用 |
|---|---|
| フレームワーク | TanStack Start (React, Vite 8) |
| 認証 | Better Auth + `genericOAuth` プラグイン (`tanstackStartCookies` 連携) |
| IdP | Dex (`staticPasswords` + `local` コネクタ) |
| DB | PostgreSQL 18 (DevContainer の `db` サービス、`sample` データベースを共用) |
| ORM | Drizzle ORM (`drizzle-adapter` provider: `pg`) |
| UI | shadcn/ui (Tailwind v4) |
| Lint / Format | Biome |

## 構成

```
[Browser] ─http://localhost:3000──▶ TanStack Start
   │                                  │
   │                                  ├─ /api/auth/*           (Better Auth ハンドラ)
   │                                  ▼
   │                              PostgreSQL (db:5432, DB: sample)
   │
   └─http://localhost:5556/dex──▶ Dex (staticPasswords)
```

`app` `db` `dex` は DevContainer で `network_mode: service:db` により同じネットワーク名前空間にあり、ブラウザ・サーバの双方から `localhost:5556/dex` で Dex に到達できる。これにより OIDC の issuer URL を 1 つに揃えている。

## 起動方法

DevContainer (VS Code Dev Containers) を前提とする。

```bash
# 初回 / 依存追加時
pnpm install

# Better Auth のスキーマを DB に反映 (初回のみ)
pnpm db:push

# 開発サーバ起動
pnpm dev
```

`http://localhost:3000/` を開く。「Dex でログイン」ボタンを押すと Dex のログイン画面に遷移する。

### ログイン用クレデンシャル

| 項目 | 値 |
|---|---|
| Email | `admin@example.com` |
| Password | `password` |

ユーザーは [.devcontainer/dex/config.yaml](.devcontainer/dex/config.yaml) の `staticPasswords` に直書きしている。

## スクリプト

| コマンド | 内容 |
|---|---|
| `pnpm dev` | 開発サーバ (port 3000, `--host` で DevContainer 外からも見える) |
| `pnpm build` | 本番ビルド |
| `pnpm check` | Biome (lint + format) + TypeScript の型チェックをまとめて実行 |
| `pnpm typecheck` | 型チェックのみ |
| `pnpm lint` | Biome の lint のみ |
| `pnpm format` | Biome の format のみ |
| `pnpm db:push` | Drizzle スキーマを DB に直接プッシュ |
| `pnpm db:generate` | マイグレーション SQL を生成 |
| `pnpm db:migrate` | マイグレーションを適用 |

## 主要ファイル

- [src/lib/auth.ts](src/lib/auth.ts) — Better Auth のサーバ側インスタンス。`genericOAuth` に Dex の `discoveryUrl` を渡し、最後に `tanstackStartCookies()` を置く
- [src/lib/auth-client.ts](src/lib/auth-client.ts) — クライアント側 `authClient`
- [src/routes/api/auth/$.ts](src/routes/api/auth/$.ts) — Better Auth のスプラットルート (`/api/auth/*`)
- [src/routes/index.tsx](src/routes/index.tsx) — ログイン UI。`createServerFn` でセッションを取得して描画分岐
- [src/db/index.ts](src/db/index.ts) — `pg.Pool` + Drizzle。HMR で接続が増えないよう `globalThis` キャッシュ
- [src/db/schema.ts](src/db/schema.ts) — Better Auth CLI が生成した Drizzle スキーマ
- [.devcontainer/compose.yaml](.devcontainer/compose.yaml) — `app`, `db`, `pgadmin4`, `dex` の構成
- [.devcontainer/dex/config.yaml](.devcontainer/dex/config.yaml) — Dex の設定 (issuer / staticClients / staticPasswords)
- [.env](.env) — ローカル開発用のシークレット (ローカル前提でコミット済み)

## ハマりどころ

- **`tanstackStartCookies()` は plugins 配列の最後に置く。** 順序を間違えると Cookie が正しくセットされない
- **Dex の issuer URL は `app` と `Browser` の双方から同じ URL で到達できないと OIDC の `iss` 検証で失敗する。** 本構成では `network_mode: service:db` でこれを担保
- **`pnpm db:push` の前に DevContainer 内で PostgreSQL の `sample` DB が立っていること。** 既存 compose で自動起動される
- **Dex 設定 (`config.yaml`) を変更した場合は dex コンテナの再作成が必要。** `docker compose -f .devcontainer/compose.yaml up -d --force-recreate dex` でリロードできる
- **`.env` の値はリポジトリにコミットしている。** ローカル開発専用の固定値であり、本番では絶対に流用しない

## 参考リンク

- [Better Auth: TanStack Start Integration](https://better-auth.com/docs/integrations/tanstack)
- [Better Auth: Generic OAuth Plugin](https://better-auth.com/docs/plugins/generic-oauth)
- [Dex: Getting Started](https://dexidp.io/docs/getting-started/)
