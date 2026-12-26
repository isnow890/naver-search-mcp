import { z } from "zod";

// 기본 DataLab 스키마
export const DatalabBaseSchema = z.object({
  startDate: z.string().describe("Start date (yyyy-mm-dd or 'today' for KST today)"),
  endDate: z.string().describe("End date (yyyy-mm-dd or 'today' for KST today)"),
  timeUnit: z
    .enum(["date", "week", "month"])
    .describe(
      "Time unit (date: daily, week: weekly, month: monthly). Daily returns one point per day for every group, so for ranges longer than about 3 months prefer week or month to keep the response small"
    ),
});

// 검색어 트렌드 선택 필터
// 쇼핑인사이트와 달리 연령 코드가 1~11(더 잘게 나뉜 구간)이고,
// 필터를 줘도 결과가 그룹별로 나뉘지 않고 해당 조건의 검색 사용자만 집계된다.
export const SearchTrendFilterSchema = z.object({
  device: z
    .enum(["pc", "mo"])
    .optional()
    .describe("Device filter (pc: PC, mo: mobile). Omit for all devices"),
  gender: z
    .enum(["m", "f"])
    .optional()
    .describe("Gender filter (m: male, f: female). Omit for all genders"),
  ages: z
    .array(
      z.enum(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"])
    )
    .optional()
    .describe(
      "Age filter codes (1: 0-12, 2: 13-18, 3: 19-24, 4: 25-29, 5: 30-34, 6: 35-39, 7: 40-44, 8: 45-49, 9: 50-54, 10: 55-59, 11: 60+). Omit for all ages. Not the same codes as the shopping insight tools"
    ),
});

// 검색어 트렌드 스키마
export const DatalabSearchSchema = DatalabBaseSchema.merge(
  SearchTrendFilterSchema
).extend({
  keywordGroups: z
    .array(
      z.object({
        groupName: z.string().describe("Group name"),
        keywords: z.array(z.string()).describe("List of keywords"),
      })
    )
    .describe("Keyword groups"),
});

// 쇼핑인사이트 공통 선택 필터
// 네이버 문서상 쇼핑인사이트 8개 엔드포인트 모두에서 device/gender/ages는 선택(N)이다.
// 생략하면 전체 사용자 기준이고, 기기별/성별/연령별 엔드포인트는 해당 축을 생략해야
// results[].data[].group 으로 나뉜 결과가 온다. 지정하면 그 값 하나로 걸러진다.
export const ShoppingFilterSchema = z.object({
  device: z
    .enum(["pc", "mo"])
    .optional()
    .describe("Device filter (pc: PC, mo: mobile). Omit for all devices"),
  gender: z
    .enum(["f", "m"])
    .optional()
    .describe("Gender filter (f: female, m: male). Omit for all genders"),
  ages: z
    .array(z.enum(["10", "20", "30", "40", "50", "60"]))
    .optional()
    .describe(
      "Age filter (10: 10-19, 20: 20-29, ..., 60: 60+). Omit for all ages"
    ),
});

// 기기별/성별/연령별 엔드포인트에서 분석 축이 되는 필드의 설명
const DeviceBreakdown = ShoppingFilterSchema.shape.device.describe(
  "Omit to get PC and mobile side by side (data[].group: 'pc' | 'mo'). Set only to restrict to one device"
);
const GenderBreakdown = ShoppingFilterSchema.shape.gender.describe(
  "Omit to get female and male side by side (data[].group: 'f' | 'm'). Set only to restrict to one gender"
);
const AgesBreakdown = ShoppingFilterSchema.shape.ages.describe(
  "Omit to get every age group side by side (data[].group: '10' ... '60'). Set only to restrict to specific age groups"
);

// 쇼핑 카테고리 코드
// 네이버는 카테고리 이름("패션의류")이나 자릿수가 틀린 코드에도 HTTP 200과 빈 data를 준다.
// 그대로 보내면 "데이터가 없는 카테고리"로 오해하게 되므로 형식이 틀린 값은 미리 거절한다.
// 형식만 검사한다. categories.json에는 대부분의 중분류 코드가 없어서, 목록에 없다고
// 거절하면 유효한 코드까지 막게 된다.
const CategoryCode = z
  .string()
  .trim()
  .regex(
    /^\d{8}$/,
    "Category must be an 8-digit code such as 50000000, not a category name. Use find_category to look up the code (카테고리 이름이 아닌 8자리 코드가 필요합니다. find_category로 코드를 찾으세요)"
  )
  .describe("8-digit category code from find_category (e.g. 50000000), not a category name");

// 쇼핑 카테고리 스키마
export const DatalabShoppingSchema = DatalabBaseSchema.merge(
  ShoppingFilterSchema
).extend({
  category: z
    .array(
      z.object({
        name: z.string().describe("Category name"),
        // 배열이지만 API는 정확히 1개만 받는다. 여러 카테고리는 category 항목을 나눠서 비교한다.
        param: z
          .array(CategoryCode)
          .length(1)
          .describe(
            "Exactly one category code. To compare categories, add one category entry per code"
          ),
      })
    )
    .describe("Array of category name and code pairs"),
});

// 기기별 트렌드 스키마
export const DatalabShoppingDeviceSchema = DatalabBaseSchema.merge(
  ShoppingFilterSchema
).extend({
  category: CategoryCode,
  device: DeviceBreakdown,
});

// 성별 트렌드 스키마
export const DatalabShoppingGenderSchema = DatalabBaseSchema.merge(
  ShoppingFilterSchema
).extend({
  category: CategoryCode,
  gender: GenderBreakdown,
});

// 연령별 트렌드 스키마
export const DatalabShoppingAgeSchema = DatalabBaseSchema.merge(
  ShoppingFilterSchema
).extend({
  category: CategoryCode,
  ages: AgesBreakdown,
});

// 키워드 트렌드 스키마
export const DatalabShoppingKeywordsSchema = DatalabBaseSchema.merge(
  ShoppingFilterSchema
).extend({
  category: CategoryCode,
  keyword: z
    .array(
      z.object({
        name: z.string().describe("Keyword name"),
        // 배열이지만 API는 정확히 1개만 받는다. 여러 키워드는 keyword 항목을 나눠서 비교한다.
        param: z
          .array(z.string())
          .length(1)
          .describe(
            "Exactly one keyword. To compare keywords, add one keyword entry per keyword"
          ),
      })
    )
    .describe("Array of keyword name and value pairs"),
});

// 키워드 기기별 트렌드 스키마
export const DatalabShoppingKeywordDeviceSchema = DatalabBaseSchema.merge(
  ShoppingFilterSchema
).extend({
  category: CategoryCode,
  keyword: z.string().describe("Search keyword"),
  device: DeviceBreakdown,
});

// 키워드 성별 트렌드 스키마
export const DatalabShoppingKeywordGenderSchema = DatalabBaseSchema.merge(
  ShoppingFilterSchema
).extend({
  category: CategoryCode,
  keyword: z.string().describe("Search keyword"),
  gender: GenderBreakdown,
});

// 키워드 연령별 트렌드 스키마
export const DatalabShoppingKeywordAgeSchema = DatalabBaseSchema.merge(
  ShoppingFilterSchema
).extend({
  category: CategoryCode,
  keyword: z.string().describe("Search keyword"),
  ages: AgesBreakdown,
});

/** @deprecated Use DatalabShoppingSchema instead. */
export const DatalabShoppingCategoryDeviceSchema = DatalabShoppingSchema;

/** @deprecated Use DatalabShoppingKeywordsSchema instead. */
export const DatalabShoppingKeywordTrendSchema = DatalabShoppingKeywordsSchema;

export type DatalabSearch = z.infer<typeof DatalabSearchSchema>;
export type DatalabShopping = z.infer<typeof DatalabShoppingSchema>;
export type DatalabShoppingDevice = z.infer<typeof DatalabShoppingDeviceSchema>;
export type DatalabShoppingGender = z.infer<typeof DatalabShoppingGenderSchema>;
export type DatalabShoppingAge = z.infer<typeof DatalabShoppingAgeSchema>;
export type DatalabShoppingKeywords = z.infer<typeof DatalabShoppingKeywordsSchema>;
export type DatalabShoppingKeywordDevice = z.infer<typeof DatalabShoppingKeywordDeviceSchema>;
export type DatalabShoppingKeywordGender = z.infer<typeof DatalabShoppingKeywordGenderSchema>;
export type DatalabShoppingKeywordAge = z.infer<typeof DatalabShoppingKeywordAgeSchema>;
