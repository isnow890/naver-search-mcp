import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  createNaverSearchServer,
  resetServerInstance,
} from "../dist/src/index.js";
import { NaverSearchClient } from "../dist/src/clients/naver-search.client.js";

// 1년치 일간 데이터와 같은 모양의 응답 (6개 연령대 × 365일)
const DAILY = {
  startDate: "2025-12-01",
  endDate: "2026-11-30",
  timeUnit: "date",
  results: [
    {
      title: "50000000",
      category: ["50000000"],
      data: Array.from({ length: 365 * 6 }, (_, i) => ({
        period: `2026-01-${String((i % 28) + 1).padStart(2, "0")}`,
        group: String(10 * ((i % 6) + 1)),
        ratio: 12.34567,
      })),
    },
  ],
};

async function connect() {
  resetServerInstance();
  const server = createNaverSearchServer({
    config: { NCP_APIGW_API_KEY_ID: "id", NCP_APIGW_API_KEY: "secret" },
  });
  NaverSearchClient.getInstance().datalabShoppingByAge = async () => DAILY;
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

test("툴 응답은 들여쓰기 없는 JSON이고 내용은 그대로다", async () => {
  const client = await connect();
  const res = await client.callTool({
    name: "datalab_shopping_by_age",
    arguments: { startDate: "2025-12-01", endDate: "2026-11-30", timeUnit: "date", category: "50000000" },
  });
  const text = res.content[0].text;
  assert.equal(text, JSON.stringify(DAILY));
  assert.deepEqual(JSON.parse(text), DAILY);
  // 들여쓰기했을 때보다 확실히 짧다.
  assert.ok(text.length < JSON.stringify(DAILY, null, 2).length * 0.6);
  await client.close();
  resetServerInstance();
});

test("데이터랩 툴의 timeUnit 설명은 긴 기간에 주간·월간을 권한다", async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  const datalabTools = tools.filter((t) => t.name.startsWith("datalab_"));
  assert.equal(datalabTools.length, 9);
  for (const tool of datalabTools) {
    const { description } = tool.inputSchema.properties.timeUnit;
    assert.match(description, /prefer week or month/, tool.name);
  }
  await client.close();
  resetServerInstance();
});
