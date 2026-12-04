import { z } from "zod";

// Find category schema - Simple and powerful!
// 빈 검색어는 모든 카테고리에 시작일치해 임의의 결과를 돌려주고,
// max_results가 0 이하이거나 매우 크면 결과가 비거나 수백 건이 한꺼번에 반환되므로 범위를 둔다.
export const FindCategorySchema = z.object({
  query: z.string().trim().min(1).describe("Korean category search query (한국어 카테고리 검색어, 예: '패션', '화장품', '가구', '휴대폰'). Supports exact match and fuzzy search with level-based priority"),
  max_results: z.number().int().min(1).max(50).optional().default(10).describe("Maximum number of results to return (반환할 최대 결과 수, 기본값: 10, 최대 50)")
});