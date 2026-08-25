import { existsSync } from "node:fs";

export function resolve(specifier, context, nextResolve) {
	if (specifier.startsWith(".") && specifier.endsWith(".js")) {
		const tsSpecifier = `${specifier.slice(0, -3)}.ts`;
		if (context.parentURL && existsSync(new URL(tsSpecifier, context.parentURL))) {
			return nextResolve(tsSpecifier, context);
		}
	}

	return nextResolve(specifier, context);
}
