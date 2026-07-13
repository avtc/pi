import { describe, expect, test } from "vitest";
import type { SourceInfo } from "../src/core/source-info.ts";
import { InteractiveMode } from "../src/modes/interactive/interactive-mode.ts";

/**
 * Tests for extension path/label formatting in the startup banner and /context.
 * Uses the same prototype.call(fakeThis, ...) pattern as interactive-mode-status.test.ts
 * to exercise private methods without constructing a full InteractiveMode.
 *
 * Two bugs fixed:
 * 1. getShortPath: the node_modules/git regexes used forward slashes only, so on
 *    Windows (backslash paths) they missed → fell back to ugly absolute paths.
 * 2. getCompactExtensionLabel (npm only): used sourceInfo.source (the REFERENCING
 *    package) as the label, so hoisted/sibling or bundled npm extensions showed
 *    the wrong package name (or collapsed to a duplicate). Now derives the label
 *    from the actual package the file lives in.
 */

function makeFakeThis() {
	const fakeThis = {
		isPackageSource: (InteractiveMode as any).prototype.isPackageSource,
		formatDisplayPath: (InteractiveMode as any).prototype.formatDisplayPath,
	} as any;
	fakeThis.getShortPath = (InteractiveMode as any).prototype.getShortPath.bind(fakeThis);
	fakeThis.getCompactPackageSourceLabel = (InteractiveMode as any).prototype.getCompactPackageSourceLabel.bind(
		fakeThis,
	);
	fakeThis.getPackageRelativePath = (InteractiveMode as any).prototype.getPackageRelativePath.bind(fakeThis);
	return fakeThis;
}

function getShortPath(fullPath: string, sourceInfo?: SourceInfo): string {
	return (InteractiveMode as any).prototype.getShortPath.call(makeFakeThis(), fullPath, sourceInfo);
}

function getCompactExtensionLabel(resourcePath: string, sourceInfo?: SourceInfo): string {
	return (InteractiveMode as any).prototype.getCompactExtensionLabel.call(makeFakeThis(), resourcePath, sourceInfo);
}

describe("getShortPath — normalizes Windows backslashes before regex", () => {
	test("npm package path with forward slashes (posix)", () => {
		const fullPath = "/home/user/.pi/agent/npm/node_modules/demo-pkg/index.ts";
		const source: SourceInfo = { path: "", source: "npm:demo-pkg", scope: "user", origin: "package" };
		expect(getShortPath(fullPath, source)).toBe("index.ts");
	});

	test("npm package path with backslashes (Windows)", () => {
		const fullPath = "C:\\Users\\user\\.pi\\agent\\npm\\node_modules\\demo-pkg\\index.ts";
		const source: SourceInfo = { path: "", source: "npm:demo-pkg", scope: "user", origin: "package" };
		expect(getShortPath(fullPath, source)).toBe("index.ts");
	});

	test("scoped npm package with backslashes (Windows)", () => {
		const fullPath = "C:\\Users\\user\\.pi\\agent\\npm\\node_modules\\@scope\\pkg\\index.ts";
		const source: SourceInfo = { path: "", source: "npm:@scope/pkg", scope: "user", origin: "package" };
		expect(getShortPath(fullPath, source)).toBe("index.ts");
	});

	test("git package path with backslashes (Windows)", () => {
		const fullPath = "C:\\Users\\user\\.pi\\agent\\git\\example.com\\user\\repo\\index.ts";
		const source: SourceInfo = { path: "", source: "git:example.com/user/repo", scope: "user", origin: "package" };
		expect(getShortPath(fullPath, source)).toBe("repo/index.ts");
	});
});

describe("getCompactExtensionLabel (npm) — labels by the ACTUAL package", () => {
	test("standalone install: label is the package name", () => {
		const fullPath = "C:\\Users\\user\\.pi\\agent\\npm\\node_modules\\demo-pkg\\index.ts";
		const sourceInfo: SourceInfo = { path: "", source: "npm:demo-pkg", scope: "user", origin: "package" };
		expect(getCompactExtensionLabel(fullPath, sourceInfo)).toBe("demo-pkg");
	});

	test("hoisted/sibling dep: labeled by actual package, not referencing package (Windows)", () => {
		// A companion hoisted to the npm root, referenced by a sibling package's
		// pi.extensions. Before the fix: showed the referencing package (wrong).
		// After: shows the actual package the file lives in.
		const fullPath = "C:\\Users\\user\\.pi\\agent\\npm\\node_modules\\demo-leaf\\index.ts";
		const sourceInfo: SourceInfo = {
			path: "",
			source: "npm:demo-mid",
			scope: "user",
			origin: "package",
			baseDir: "C:\\Users\\user\\.pi\\agent\\npm\\node_modules\\demo-mid",
		};
		expect(getCompactExtensionLabel(fullPath, sourceInfo)).toBe("demo-leaf");
	});

	test("bundled/nested dep: labeled by actual package, not host (Windows)", () => {
		// A companion nested inside a host's node_modules.
		const fullPath = "C:\\Users\\user\\.pi\\agent\\npm\\node_modules\\demo-host\\node_modules\\demo-mid\\index.ts";
		const sourceInfo: SourceInfo = {
			path: "",
			source: "npm:demo-host",
			scope: "user",
			origin: "package",
			baseDir: "C:\\Users\\user\\.pi\\agent\\npm\\node_modules\\demo-host",
		};
		expect(getCompactExtensionLabel(fullPath, sourceInfo)).toBe("demo-mid");
	});

	test("hoisted/sibling dep on posix: labeled by actual package", () => {
		const fullPath = "/home/user/.pi/agent/npm/node_modules/demo-leaf/index.ts";
		const sourceInfo: SourceInfo = {
			path: "",
			source: "npm:demo-mid",
			scope: "user",
			origin: "package",
			baseDir: "/home/user/.pi/agent/npm/node_modules/demo-mid",
		};
		expect(getCompactExtensionLabel(fullPath, sourceInfo)).toBe("demo-leaf");
	});

	test("non-index entry shows actualPackage:subpath", () => {
		const fullPath = "C:\\Users\\user\\.pi\\agent\\npm\\node_modules\\demo-pkg\\src\\feature.ts";
		const sourceInfo: SourceInfo = { path: "", source: "npm:demo-host", scope: "user", origin: "package" };
		expect(getCompactExtensionLabel(fullPath, sourceInfo)).toBe("demo-pkg:src/feature.ts");
	});

	test("scoped package: labeled by actual scoped name", () => {
		const fullPath = "C:\\Users\\user\\.pi\\agent\\npm\\node_modules\\@scope\\pkg\\index.ts";
		const sourceInfo: SourceInfo = { path: "", source: "npm:demo-host", scope: "user", origin: "package" };
		expect(getCompactExtensionLabel(fullPath, sourceInfo)).toBe("@scope/pkg");
	});
});
