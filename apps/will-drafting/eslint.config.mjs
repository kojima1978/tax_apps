import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // `_` で始まる名前は「取り除くために受けるだけ」の印
  { rules: { "@typescript-eslint/no-unused-vars": ["warn", { varsIgnorePattern: "^_", argsIgnorePattern: "^_" }] } },
  // 読み込みの effect はどれも通信を待ってから state を書く。この規則は await をまたいだ先まで同期とみなす
  { rules: { "react-hooks/set-state-in-effect": "off" } },
  // src/shared は ../../shared の写し（原本の側で検査する）
  globalIgnores([".next/**", "node_modules/**", "src/shared/**"]),
]);
