#!/usr/bin/env node
import { readFileSync, realpathSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { NaverSearchClient } from "./clients/naver-search.client.js";
import { searchToolHandlers } from "./handlers/search.handlers.js";
import { datalabToolHandlers } from "./handlers/datalab.handlers.js";
import {
  SearchArgsSchema,
  SearchWithoutSortArgsSchema,
  KinSearchArgsSchema,
  ImageSearchArgsSchema,
  NaverLocalSearchParamsSchema,
} from "./schemas/search.schemas.js";
import {
  DatalabSearchSchema,
  DatalabShoppingSchema,
  DatalabShoppingDeviceSchema,
  DatalabShoppingGenderSchema,
  DatalabShoppingAgeSchema,
  DatalabShoppingKeywordsSchema,
  DatalabShoppingKeywordDeviceSchema,
  DatalabShoppingKeywordGenderSchema,
  DatalabShoppingKeywordAgeSchema,
} from "./schemas/datalab.schemas.js";
import { FindCategorySchema } from "./schemas/category.schemas.js";
import { findCategoryHandler, clearCategoriesCache } from "./handlers/category.handlers.js";
import { resolveCredentials } from "./config/credentials.js";

// 빌드 결과물(dist/src/index.js) 기준 두 단계 위가 패키지 루트다.
// 버전을 하드코딩하면 릴리스할 때마다 serverInfo가 뒤처진다.
const { version: PACKAGE_VERSION } = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "..", "..", "package.json"),
    "utf8"
  ).toString()
);

// Configuration schema for programmatic server creation and stdio startup
export const configSchema = z.object({
  NAVER_CLIENT_ID: z.string().optional().describe("네이버 개발자센터 Client ID"),
  NAVER_CLIENT_SECRET: z
    .string()
    .optional()
    .describe("네이버 개발자센터 Client Secret"),
  NCP_APIGW_API_KEY_ID: z
    .string()
    .optional()
    .describe("NAVER API HUB Client ID"),
  NCP_APIGW_API_KEY: z
    .string()
    .optional()
    .describe("NAVER API HUB Client Secret"),
});

// 모든 툴은 네이버 데이터를 조회만 하고 바꾸지 않는다.
// openWorldHint는 외부 서비스(네이버 API)를 호출하는지 여부다.
const NAVER_API_TOOL = { readOnlyHint: true, openWorldHint: true } as const;
const LOCAL_DATA_TOOL = { readOnlyHint: true, openWorldHint: false } as const;

// Global server instance to prevent memory leaks
let globalServerInstance: McpServer | null = null;
let currentConfig: z.infer<typeof configSchema> | null = null;

/**
 * 서버 인스턴스와 관련 리소스 정리 (메모리 누수 방지)
 */
export function resetServerInstance(): void {
  if (globalServerInstance) {
    // 클라이언트 인스턴스 정리
    NaverSearchClient.destroyInstance();

    // 카테고리 캐시 정리
    clearCategoriesCache();

    globalServerInstance = null;
    currentConfig = null;

    console.error("Server instance and resources cleaned up");
  }
}

/**
 * 설정 변경 감지 함수
 */
function isConfigChanged(newConfig: z.infer<typeof configSchema>): boolean {
  if (!currentConfig) return true;
  return (
    currentConfig.NAVER_CLIENT_ID !== newConfig.NAVER_CLIENT_ID ||
    currentConfig.NAVER_CLIENT_SECRET !== newConfig.NAVER_CLIENT_SECRET ||
    currentConfig.NCP_APIGW_API_KEY_ID !== newConfig.NCP_APIGW_API_KEY_ID ||
    currentConfig.NCP_APIGW_API_KEY !== newConfig.NCP_APIGW_API_KEY
  );
}

export function createNaverSearchServer({
  config,
}: {
  config: z.infer<typeof configSchema>;
}) {
  // 설정이 변경된 경우 기존 인스턴스 정리
  if (globalServerInstance && isConfigChanged(config)) {
    console.error("Configuration changed, resetting server instance");
    resetServerInstance();
  }

  // Reuse existing server instance to prevent memory leaks
  // 첫 호출과 같은 타입(Server)을 돌려줘야 호출 횟수에 따라 반환값이 달라지지 않는다.
  if (globalServerInstance) {
    return globalServerInstance.server;
  }

  // Create a new MCP server only once
  const server = new McpServer({
    name: "naver-search",
    version: PACKAGE_VERSION,
  });

  // Initialize Naver client with config
  const credentials = resolveCredentials(config);
  console.error(
    `Using ${
      credentials.provider === "hub"
        ? "NAVER API HUB"
        : "네이버 개발자센터 (2027-06-30 지원 종료 예정)"
    }`
  );
  if (credentials.warning) {
    console.error(`[경고] ${credentials.warning}`);
  }
  const client = NaverSearchClient.getInstance();
  client.initialize(credentials);

  server.registerTool(
    "search_webkr",
    {
      title: "네이버 웹문서 검색",
      annotations: NAVER_API_TOOL,
      description:
        "🌐 Search Korean web documents and general content. Comprehensive search across Korean websites and online content. Find articles, information, and documents from various Korean sources. (네이버 웹문서 검색 - 한국 웹사이트 종합 검색)",
      inputSchema: SearchWithoutSortArgsSchema.shape,
    },
    async (args) => {
      const result = await searchToolHandlers.search_webkr(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "search_news",
    {
      title: "네이버 뉴스 검색",
      annotations: NAVER_API_TOOL,
      description:
        "📰 Search latest Korean news articles from major outlets. Perfect for current events, breaking news, and recent developments. Covers politics, economy, society, and international news. (네이버 뉴스 검색 - 최신 뉴스와 시사 정보)",
      inputSchema: SearchArgsSchema.shape,
    },
    async (args) => {
      const result = await searchToolHandlers.search_news(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "search_blog",
    {
      title: "네이버 블로그 검색",
      annotations: NAVER_API_TOOL,
      description:
        "✍️ Search personal blogs and reviews for authentic user experiences. Great for product reviews, personal stories, detailed tutorials, and real user opinions. Find genuine Korean perspectives. (네이버 블로그 검색 - 실제 사용자 후기와 개인적 경험)",
      inputSchema: SearchArgsSchema.shape,
    },
    async (args) => {
      const result = await searchToolHandlers.search_blog(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "search_image",
    {
      title: "네이버 이미지 검색",
      annotations: NAVER_API_TOOL,
      description:
        "🖼️ Search for images with Korean context and relevance. Find visual content, infographics, charts, and photos related to your search terms. Great for visual research and content discovery. Use `filter` (large/medium/small) to restrict image size. (네이버 이미지 검색 - 시각적 컨텐츠 발견)",
      inputSchema: ImageSearchArgsSchema.shape,
    },
    async (args) => {
      const result = await searchToolHandlers.search_image(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "search_kin",
    {
      title: "네이버 지식iN 검색",
      annotations: NAVER_API_TOOL,
      description:
        "❓ Search Naver KnowledgeiN for Q&A and community-driven answers. Find solutions to problems, get expert advice, and discover community insights on various topics. Sort by `point` to rank by rating. (네이버 지식iN 검색 - 질문과 답변, 커뮤니티 지식)",
      inputSchema: KinSearchArgsSchema.shape,
    },
    async (args) => {
      const result = await searchToolHandlers.search_kin(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "search_encyc",
    {
      title: "네이버 지식백과 검색",
      annotations: NAVER_API_TOOL,
      description:
        "📖 Search Naver Encyclopedia for authoritative knowledge and definitions. Best for academic research, getting reliable information, and understanding Korean concepts and terminology. (네이버 지식백과 검색 - 신뢰할 수 있는 정보와 정의)",
      inputSchema: SearchWithoutSortArgsSchema.shape,
    },
    async (args) => {
      const result = await searchToolHandlers.search_encyc(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "search_local",
    {
      title: "네이버 지역 검색",
      annotations: NAVER_API_TOOL,
      description:
        "📍 Search for local businesses, restaurants, and places in Korea. Find location information, reviews, contact details, and business hours for Korean establishments. Returns 1 result by default; set `display` up to 5. There is no next page: `start` only supports 1. (네이버 지역 검색 - 지역 업체와 장소 정보, 기본 1개·최대 5개)",
      inputSchema: NaverLocalSearchParamsSchema.shape,
    },
    async (args) => {
      const result = await searchToolHandlers.search_local(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "search_cafearticle",
    {
      title: "네이버 카페글 검색",
      annotations: NAVER_API_TOOL,
      description:
        "☕ Search Naver Cafe articles for community discussions and specialized content. Find niche communities, hobby groups, and specialized discussions on various topics. (네이버 카페글 검색 - 커뮤니티 토론과 전문 정보)",
      inputSchema: SearchArgsSchema.shape,
    },
    async (args) => {
      const result = await searchToolHandlers.search_cafearticle(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  // Register datalab tools
  server.registerTool(
    "datalab_search",
    {
      title: "검색어 트렌드",
      annotations: NAVER_API_TOOL,
      description:
        "📊 Analyze search keyword trends over time using Naver DataLab. Track popularity changes, seasonal patterns, and compare multiple keywords. Perfect for market research and trend analysis. Optional device/gender/ages filters count only matching searchers (e.g. mobile searches by women aged 19-29: device 'mo', gender 'f', ages ['3','4']); results are not split by segment. Ratios are relative within each call (the highest point in that call is 100), so separate calls per segment show how keywords compare within each segment, not which segment searches more. (네이버 데이터랩 검색어 트렌드 분석 - device/gender/ages로 검색 사용자 조건을 좁힐 수 있습니다. 비율은 호출마다 최댓값을 100으로 맞춘 상대값이라, 따로 호출한 결과끼리 검색량을 비교할 수는 없습니다)",
      inputSchema: DatalabSearchSchema.shape,
    },
    async (args) => {
      const result = await datalabToolHandlers.datalab_search(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "datalab_shopping_category",
    {
      title: "쇼핑 분야별 트렌드",
      annotations: NAVER_API_TOOL,
      description:
        "🛍️ STEP 2: Analyze shopping category trends over time. Use find_category first to get category codes. BUSINESS CASES: Market size analysis, seasonal trend identification, category performance comparison. EXAMPLE: Compare '패션의류' vs '화장품' trends over 6 months. Optional device/gender/ages filters narrow the audience (e.g. women in their 20s on mobile). (네이버 쇼핑 카테고리별 트렌드 분석 - 먼저 find_category 도구로 카테고리 코드를 찾으세요)",
      inputSchema: DatalabShoppingSchema.shape,
    },
    async (args) => {
      const result = await datalabToolHandlers.datalab_shopping_category(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "datalab_shopping_by_device",
    {
      title: "쇼핑 분야 기기별 트렌드",
      annotations: NAVER_API_TOOL,
      description:
        "📱 Analyze shopping trends by device (PC vs Mobile). Use find_category first. Leave `device` empty to get PC and mobile side by side in one response (data[].group); set it only to restrict to specific group(s). Optional device/gender/ages filters narrow the audience. BUSINESS CASES: Mobile commerce strategy, responsive design priority, device-specific campaigns. EXAMPLE: 'PC 사용자가 더 많이 구매하는 카테고리는?' (기기별 쇼핑 트렌드 분석 - device를 비우면 PC/모바일을 함께 비교합니다. 먼저 find_category 도구로 카테고리 코드를 찾으세요)",
      inputSchema: DatalabShoppingDeviceSchema.shape,
    },
    async (args) => {
      const result = await datalabToolHandlers.datalab_shopping_by_device(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "datalab_shopping_by_gender",
    {
      title: "쇼핑 분야 성별 트렌드",
      annotations: NAVER_API_TOOL,
      description:
        "👥 Analyze shopping trends by gender (Male vs Female). Use find_category first. Leave `gender` empty to get female and male side by side in one response (data[].group); set it only to restrict to specific group(s). Optional device/gender/ages filters narrow the audience. BUSINESS CASES: Gender-targeted marketing, product positioning, demographic analysis. EXAMPLE: '화장품 쇼핑에서 남녀 비율은?' (성별 쇼핑 트렌드 분석 - gender를 비우면 남녀를 함께 비교합니다. 먼저 find_category 도구로 카테고리 코드를 찾으세요)",
      inputSchema: DatalabShoppingGenderSchema.shape,
    },
    async (args) => {
      const result = await datalabToolHandlers.datalab_shopping_by_gender(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "datalab_shopping_by_age",
    {
      title: "쇼핑 분야 연령별 트렌드",
      annotations: NAVER_API_TOOL,
      description:
        "👶👦👨👴 Analyze shopping trends by age groups (10s, 20s, 30s, 40s, 50s, 60s+). Use find_category first. Leave `ages` empty to get every age group side by side in one response (data[].group); set it only to restrict to specific group(s). Optional device/gender/ages filters narrow the audience. BUSINESS CASES: Age-targeted products, generational preferences, lifecycle marketing. EXAMPLE: '개발 도구는 어느 연령대가 많이 구매하나?' (연령별 쇼핑 트렌드 - ages를 비우면 전 연령대를 함께 비교합니다. 먼저 find_category 도구로 카테고리 코드를 찾으세요)",
      inputSchema: DatalabShoppingAgeSchema.shape,
    },
    async (args) => {
      const result = await datalabToolHandlers.datalab_shopping_by_age(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "datalab_shopping_keywords",
    {
      title: "쇼핑 키워드 트렌드",
      annotations: NAVER_API_TOOL,
      description:
        "🔍 Compare specific keywords within a shopping category. Use find_category first. BUSINESS CASES: Product keyword optimization, competitor analysis, search trend identification. EXAMPLE: Within '패션' category, compare '원피스' vs '자켓' vs '드레스' trends. Optional device/gender/ages filters narrow the audience (e.g. women in their 20s on mobile). (카테고리 내 키워드 비교 - 먼저 find_category 도구로 카테고리 코드를 찾으세요)",
      inputSchema: DatalabShoppingKeywordsSchema.shape,
    },
    async (args) => {
      const result = await datalabToolHandlers.datalab_shopping_keywords(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "datalab_shopping_keyword_by_device",
    {
      title: "쇼핑 키워드 기기별 트렌드",
      annotations: NAVER_API_TOOL,
      description:
        "📱🔍 Analyze keyword performance by device within shopping categories. Use find_category first to get category codes. Leave `device` empty to get PC and mobile side by side in one response (data[].group); set it only to restrict to specific group(s). Optional device/gender/ages filters narrow the audience. Perfect for understanding mobile vs desktop shopping behavior for specific products. (쇼핑 키워드 기기별 트렌드 - device를 비우면 PC/모바일을 함께 비교합니다. 먼저 find_category 도구로 카테고리 코드를 찾으세요)",
      inputSchema: DatalabShoppingKeywordDeviceSchema.shape,
    },
    async (args) => {
      const result =
        await datalabToolHandlers.datalab_shopping_keyword_by_device(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "datalab_shopping_keyword_by_gender",
    {
      title: "쇼핑 키워드 성별 트렌드",
      annotations: NAVER_API_TOOL,
      description:
        "👥🔍 Analyze keyword performance by gender within shopping categories. Use find_category first to get category codes. Leave `gender` empty to get female and male side by side in one response (data[].group); set it only to restrict to specific group(s). Optional device/gender/ages filters narrow the audience. Essential for gender-targeted marketing and product positioning strategies. (쇼핑 키워드 성별 트렌드 - gender를 비우면 남녀를 함께 비교합니다. 먼저 find_category 도구로 카테고리 코드를 찾으세요)",
      inputSchema: DatalabShoppingKeywordGenderSchema.shape,
    },
    async (args) => {
      const result =
        await datalabToolHandlers.datalab_shopping_keyword_by_gender(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    "datalab_shopping_keyword_by_age",
    {
      title: "쇼핑 키워드 연령별 트렌드",
      annotations: NAVER_API_TOOL,
      description:
        "👶👦👨👴🔍 Analyze keyword performance by age groups within shopping categories. Use find_category first to get category codes. Leave `ages` empty to get every age group side by side in one response (data[].group); set it only to restrict to specific group(s). Optional device/gender/ages filters narrow the audience. Perfect for age-targeted marketing and understanding generational shopping preferences. (쇼핑 키워드 연령별 트렌드 - ages를 비우면 전 연령대를 함께 비교합니다. 먼저 find_category 도구로 카테고리 코드를 찾으세요)",
      inputSchema: DatalabShoppingKeywordAgeSchema.shape,
    },
    async (args) => {
      const result = await datalabToolHandlers.datalab_shopping_keyword_by_age(
        args
      );
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  // Register category search tool
  server.registerTool(
    "find_category",
    {
      title: "쇼핑 카테고리 코드 찾기",
      annotations: LOCAL_DATA_TOOL,
      description:
        "🚀 STEP 1: Find shopping categories with Korean search terms. Search in KOREAN (패션, 화장품, 디지털/가전, etc.) to find category codes needed for datalab tools. Smart fuzzy matching finds similar categories even with partial matches. (카테고리 검색: 한국어로 검색하여 데이터랩 분석에 필요한 카테고리 코드를 찾아주는 필수 도구)",
      inputSchema: FindCategorySchema.shape,
    },
    async (args) => {
      const result = await findCategoryHandler(args);
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  // Cache the server instance and config
  globalServerInstance = server;
  currentConfig = config;

  return server.server;
}

// Export the server factory for programmatic consumers
export default createNaverSearchServer;

function registerShutdownHandlers({
  server,
  transport,
}: {
  server: ReturnType<typeof createNaverSearchServer>;
  transport: StdioServerTransport;
}): void {
  let shuttingDown = false;

  const shutdown = async (reason: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.error(`Shutting down: ${reason}`);

    try {
      await server.close();
    } catch (error) {
      console.error("Error while closing server:", error);
    } finally {
      resetServerInstance();
    }

    process.exit(exitCode);
  };

  transport.onclose = () => {
    void shutdown("transport closed");
  };

  transport.onerror = (error) => {
    console.error("Transport error:", error);
    void shutdown("transport error", 1);
  };

  const handleStdinClosed = () => {
    void shutdown("stdin closed");
  };

  process.stdin.once("end", handleStdinClosed);
  process.stdin.once("close", handleStdinClosed);

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

// Main function to run the server when executed directly
async function main() {
  try {
    console.error("Starting Naver Search MCP Server...");

    // Get config from environment variables
    const config = {
      NAVER_CLIENT_ID: process.env.NAVER_CLIENT_ID,
      NAVER_CLIENT_SECRET: process.env.NAVER_CLIENT_SECRET,
      NCP_APIGW_API_KEY_ID: process.env.NCP_APIGW_API_KEY_ID,
      NCP_APIGW_API_KEY: process.env.NCP_APIGW_API_KEY,
    };

    console.error("Environment variables:", {
      NAVER_CLIENT_ID: config.NAVER_CLIENT_ID
        ? `[${config.NAVER_CLIENT_ID.length} chars]`
        : "undefined",
      NAVER_CLIENT_SECRET: config.NAVER_CLIENT_SECRET
        ? `[${config.NAVER_CLIENT_SECRET.length} chars]`
        : "undefined",
      NCP_APIGW_API_KEY_ID: config.NCP_APIGW_API_KEY_ID
        ? `[${config.NCP_APIGW_API_KEY_ID.length} chars]`
        : "undefined",
      NCP_APIGW_API_KEY: config.NCP_APIGW_API_KEY
        ? `[${config.NCP_APIGW_API_KEY.length} chars]`
        : "undefined",
    });

    // 자격증명 유효성은 여기서 먼저 확인한다 (실패 시 명확한 안내와 함께 종료)
    resolveCredentials(config);

    // Validate config
    const validatedConfig = configSchema.parse(config);
    console.error("Config validated successfully");

    // Create server instance
    const serverFactory = createNaverSearchServer({ config: validatedConfig });
    console.error("Server factory created");

    // Create transport and run server
    const transport = new StdioServerTransport();
    console.error("Transport created, connecting...");

    registerShutdownHandlers({ server: serverFactory, transport });

    await serverFactory.connect(transport);
    console.error("Server connected and running");
  } catch (error) {
    console.error("Error in main function:", error);
    throw error;
  }
}

// Run main function if this file is executed directly
// Note: Always run main in CLI mode since this is an MCP server
console.error("Starting MCP server initialization...");
console.error("process.argv:", process.argv);

/**
 * 이 파일이 진입점으로 실행됐는지 판별한다.
 * npx·전역 설치는 bin 심볼릭 링크로 실행되므로 argv[1]과 이 파일을 realpath로 비교한다.
 * 파일명("index.js")이나 argv 문자열("naver-search-mcp")로 추측하면, 이 모듈을
 * import만 한 다른 프로그램에서도 stdio 서버가 떠서 프로세스를 가로챈다.
 */
function isEntryPoint(): boolean {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(process.argv[1]) ===
      realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

const isMainModule = isEntryPoint();
console.error("isMainModule:", isMainModule);

if (isMainModule) {
  console.error("Running as main module, starting server...");
  main().catch((error) => {
    console.error("Server failed to start:", error);
    process.exit(1);
  });
} else {
  console.error("Not running as main module, skipping server start");
}
