import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  createNaverSearchServer,
  resetServerInstance,
} from "../dist/src/index.js";

async function listTools() {
  resetServerInstance();
  const server = createNaverSearchServer({
    config: { NCP_APIGW_API_KEY_ID: "id", NCP_APIGW_API_KEY: "secret" },
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const { tools } = await client.listTools();
  await client.close();
  resetServerInstance();
  return tools;
}

test("모든 툴은 조회 전용으로 표시된다", async () => {
  const tools = await listTools();
  assert.equal(tools.length, 18);
  for (const tool of tools) {
    assert.equal(tool.annotations?.readOnlyHint, true, tool.name);
  }
});

test("네이버 API를 호출하는 툴만 openWorldHint가 true다", async () => {
  for (const tool of await listTools()) {
    // find_category는 번들된 카테고리 데이터만 읽는다.
    const expected = tool.name !== "find_category";
    assert.equal(tool.annotations?.openWorldHint, expected, tool.name);
  }
});

test("모든 툴은 서로 다른 표시 이름(title)을 가진다", async () => {
  const titles = (await listTools()).map((t) => t.title);
  for (const title of titles) assert.ok(title, "title이 비어 있다");
  assert.equal(new Set(titles).size, titles.length);
});
