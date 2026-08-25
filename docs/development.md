# Development

## Release

Use this checklist for a release. In this example we use version `0.2.1`.

1. Update the package version in `package.json` and `package-lock.json`:

   ```bash
   npm version 0.2.1 --no-git-tag-version
   ```

   Update any documentation that contains an explicit version.

2. Run the checks and inspect the package contents:

   ```bash
   npm ci
   npm run check
   npm test
   npm pack --dry-run
   ```

3. Commit and push the release:

   ```bash
   git add package.json package-lock.json README.md
   git commit -m "Release v0.2.1"
   git push origin main
   ```

   Wait for CI to pass before continuing.

4. Create and push the matching Git tag:

   ```bash
   git tag v0.2.1
   git push origin v0.2.1
   ```

5. Log in to npm if needed and publish the package:

   ```bash
   npm login --registry=https://registry.npmjs.org/
   npm whoami --registry=https://registry.npmjs.org/
   npm publish --access public
   ```

   The publishing account must have access to the `@hypnoglow` scope.

6. Verify the published package and tag:

   ```bash
   npm view @hypnoglow/pi-llama-swap@0.2.1 version dist.tarball
   npm view @hypnoglow/pi-llama-swap dist-tags
   git ls-remote --tags origin v0.2.1
   ```

   Published npm versions are immutable. If a release contains a mistake, fix it in the next version.
