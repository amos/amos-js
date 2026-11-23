import { describe, expect, test } from "vitest";
import {
  DEFAULT_FONT_FAMILY,
  DEFAULT_FONTS,
  SYSTEM_FONT_FAMILY,
} from "./appearance-defaults";
import { resolveSkeletonFontFamily, skeletonRulesToCss } from "./form-skeleton";
import { type Appearance, THEME_VARIABLES } from "./types";

describe("resolveSkeletonFontFamily", () => {
  test("omitted appearance uses Inter", () => {
    expect(resolveSkeletonFontFamily(undefined)).toBe(DEFAULT_FONT_FAMILY);
  });

  test("omitted fonts uses Inter", () => {
    expect(resolveSkeletonFontFamily({})).toBe(DEFAULT_FONT_FAMILY);
    expect(resolveSkeletonFontFamily({ fonts: DEFAULT_FONTS })).toBe(
      DEFAULT_FONT_FAMILY,
    );
  });

  test("fonts: [] uses the system stack", () => {
    expect(resolveSkeletonFontFamily({ fonts: [] })).toBe(SYSTEM_FONT_FAMILY);
  });

  test("fonts: [] keeps an explicit --font-family", () => {
    expect(
      resolveSkeletonFontFamily({
        fonts: [],
        themeVariables: { "--font-family": "Georgia, ui-serif, serif" },
      }),
    ).toBe("Georgia, ui-serif, serif");
  });

  test("empty --font-family falls through to the fonts default", () => {
    expect(
      resolveSkeletonFontFamily({
        fonts: [],
        themeVariables: { "--font-family": "  " },
      }),
    ).toBe(SYSTEM_FONT_FAMILY);
  });
});

describe("skeletonRulesToCss", () => {
  test("emits resting Input and Label declarations", () => {
    const css = skeletonRulesToCss(".scope", {
      ".Input": { fontSize: "1rem", padding: "8px" },
      ".Label": { fontWeight: "600" },
    });
    expect(css).toContain(".scope .amos-js-form-skeleton-input");
    expect(css).toContain("font-size: 1rem;");
    expect(css).toContain("padding: 8px;");
    expect(css).toContain(".scope .amos-js-form-skeleton-label");
    expect(css).toContain("font-weight: 600;");
  });

  test("appends a system font-family fallback", () => {
    const css = skeletonRulesToCss(".scope", {
      ".Input": { fontFamily: "Source Serif 4, ui-serif, serif" },
    });
    expect(css).toContain(
      `font-family: Source Serif 4, ui-serif, serif, ${SYSTEM_FONT_FAMILY};`,
    );
  });

  test("ignores hover and invalid selectors", () => {
    const css = skeletonRulesToCss(".scope", {
      ".Input:hover": { fontSize: "2rem" },
      ".Input--invalid": { boxShadow: "none" },
    });
    expect(css).toBeUndefined();
  });

  test("drops values that would break out of a style tag", () => {
    const css = skeletonRulesToCss(".scope", {
      ".Input": {
        fontSize: "</style><img src=x>",
        color: "red",
      },
    });
    expect(css).toContain("color: red;");
    expect(css).not.toContain("</style>");
  });

  test("drops CSS-escape and url() values", () => {
    expect(
      skeletonRulesToCss(".scope", {
        ".Input": { fontSize: "16px\\3b color: red" },
      }),
    ).toBeUndefined();
    expect(
      skeletonRulesToCss(".scope", {
        ".Input": { backgroundColor: "url(https://evil.example)" },
      }),
    ).toBeUndefined();
  });

  test("allows var(--token) for allowlisted theme variables", () => {
    const css = skeletonRulesToCss(".scope", {
      ".Input": { color: "var(--primary)" },
    });
    expect(css).toContain("color: var(--primary);");
  });

  test("ignores keys that are not rule properties, inherited ones included", () => {
    const rules: Appearance["rules"] = JSON.parse(
      '{".Input":{"constructor":"red","toString":"red","float":"left","color":"blue"}}',
    );
    const css = skeletonRulesToCss(".scope", rules);
    expect(css).toContain("color: blue;");
    expect(css).not.toContain("red");
    expect(css).not.toContain("left");
  });

  test("allows var() for every theme variable and no other name", () => {
    for (const name of THEME_VARIABLES) {
      expect(
        skeletonRulesToCss(".scope", { ".Input": { color: `var(${name})` } }),
      ).toContain(`color: var(${name});`);
    }
    expect(
      skeletonRulesToCss(".scope", { ".Input": { color: "var(--other)" } }),
    ).toBeUndefined();
  });
});
