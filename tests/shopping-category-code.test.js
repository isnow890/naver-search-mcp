import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  createNaverSearchServer,
  resetServerInstance,
} from "../dist/src/index.js";
import { NaverSearchClient } from "../dist/src/clients/naver-search.client.js";
import { DatalabShoppingDeviceSchema } from "../dist/src/schemas/datalab.schemas.js";

const RANGE = { startDate: "2026-10-01", endDate: "2026-11-30", timeUnit: "month" };

// 툴 이름 → 호출되는 클라이언트 메서드, 카테고리 코드를 받아 입력을 만드는 함수
const TOOLS = {
  datalab_shopping_category: ["datalabShoppingCategory", (code) => ({ category: [{ name: "a", param: [code] }] })],
  datalab_shopping_by_device: ["datalabShoppingByDevice", (code) => ({ category: code })],
  datalab_shopping_by_gender: ["datalabShoppingByGender", (code) => ({ category: code })],
  datalab_shopping_by_age: ["datalabShoppingByAge", (code) => ({ category: code })],
  datalab_shopping_keywords: ["datalabShoppingKeywords", (code) => ({ category: code, keyword: [{ name: "원피스", param: ["원피스"] }] })],
  datalab_shopping_keyword_by_device: ["datalabShoppingKeywordByDevice", (code) => ({ category: code, keyword: "원피스" })],
  datalab_shopping_keyword_by_gender: ["datalabShoppingKeywordByGender", (code) => ({ category: code, keyword: "원피스" })],
  datalab_shopping_keyword_by_age: ["datalabShoppingKeywordByAge", (code) => ({ category: code, keyword: "원피스" })],
};

// 실제 서버에 MCP 클라이언트를 붙이고, 네이버 호출은 요청 본문만 기록하는 스텁으로 바꾼다.
async function connect() {
  resetServerInstance();
  const server = createNaverSearchServer({
    config: { NCP_APIGW_API_KEY_ID: "id", NCP_APIGW_API_KEY: "secret" },
  });
  const sent = [];
  const naver = NaverSearchClient.getInstance();
  for (const [method] of Object.values(TOOLS)) {
    naver[method] = async (params) => {
      sent.push(params);
      return { results: [] };
    };
  }
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return { client, sent };
}

test("쇼핑 툴 8개는 코드가 아닌 카테고리를 네이버 호출 전에 거절하고 find_category를 안내한다", async () => {
  const { client, sent } = await connect();
  for (const [name, [, build]] of Object.entries(TOOLS)) {
    for (const bad of ["패션의류", "5000000", "500000001", ""]) {
      await assert.rejects(
        () => client.callTool({ name, arguments: { ...RANGE, ...build(bad) } }),
        /find_category/,
        `${name}: ${JSON.stringify(bad)}`
      );
    }
  }
  assert.equal(sent.length, 0);
  await client.close();
  resetServerInstance();
});

test("8자리 코드는 그대로 전달하고, 앞뒤 공백은 제거한다", async () => {
  const { client, sent } = await connect();
  for (const [name, [, build]] of Object.entries(TOOLS)) {
    // 99999999처럼 목록에 없는 코드도 형식이 맞으면 막지 않는다 (중분류 코드는 목록에 없다).
    for (const [input, expected] of [["50000000", "50000000"], [" 50000000 ", "50000000"], ["99999999", "99999999"]]) {
      const res = await client.callTool({ name, arguments: { ...RANGE, ...build(input) } });
      assert.ok(!res.isError, `${name}: ${res.content?.[0]?.text}`);
      assert.deepEqual(sent.at(-1).category, build(expected).category, name);
    }
  }
  await client.close();
  resetServerInstance();
});

test("category/keyword의 param은 정확히 1개만 받는다", async () => {
  const { client, sent } = await connect();
  const category = (param) => ["datalab_shopping_category", { ...RANGE, category: [{ name: "a", param }] }];
  const keyword = (param) => ["datalab_shopping_keywords", { ...RANGE, category: "50000000", keyword: [{ name: "a", param }] }];
  for (const [name, args] of [category([]), category(["50000000", "50000001"]), keyword([]), keyword(["원피스", "자켓"])]) {
    await assert.rejects(() => client.callTool({ name, arguments: args }), /Invalid arguments/, name);
  }
  assert.equal(sent.length, 0);
  await client.close();
  resetServerInstance();
});

test("번들된 카테고리 코드는 모두 통과한다", () => {
  const categories = JSON.parse(
    readFileSync(new URL("../data/categories.json", import.meta.url), "utf8")
  );
  for (const { code } of categories) {
    assert.equal(DatalabShoppingDeviceSchema.shape.category.safeParse(code).success, true, code);
  }
});
