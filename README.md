# one-experimental

Experimental versions of ONE packages.
These exist, so that we can freely experiment without breaking the official one packages.
All packages provided here are build on every commit and the resulting packages are provided via the GitHub Package Registry under the `@refinio` scope.
To distinguish them from the official packages, they have the `-exp` suffix in their names.

## Packages

- `@refinio/one.core-exp` - Experimental version of one.core
- `@refinio/one.models-exp` - Experimental version of one.models

## Usage

Packages are published to GitHub Packages and can be installed via npm/pnpm.
First set up your `.npmrc` to use GitHub Packages:

```
@refinio:registry=https://npm.pkg.github.com/
# Only the CI uses auth via this token. For local development use
# npm login --registry=https://npm.pkg.github.com --scope=@refinio
# with a personal access token with read:packages permission.
# In a local env, you can ignore warning about missing token in .npmrc.
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

Then we need to tell npm to use a token for authentication, when attempting to install packages from GitHub Packages.

```bash
npm login --registry=https://npm.pkg.github.com --scope=@refinio
```
As username, provide your GitHub username (all lowercase), as password provide a valid `GITHUB_TOKEN` with the `read:packages` scope, and for email provide your GitHub email address.
Note, that only classic tokens are [supported for GitHub Packages at the moment](https://github.com/github/roadmap/issues/558).
Due to this limiation, these token provide access to packages of all organizations you are member of!

Then install the experimental packages as needed.
Note, that at the moment, we don't set up version aliases like `latest`.
So an install without a version specifier will not work.
However, we set up tags for branches, so you can install the latest build from a branch like this:

```bash
npm install @refinio/one.core-exp@main
npm install @refinio/one.models-exp@feature-foo
```
You can further browse all available packages and their versions [here](https://github.com/orgs/refinio/packages).
The current version numbers have the following format:
`${base-version}-${commitHash}`, e.g. `0.6.1-beta-3-b4fa01b9d`.

```bash
npm install @refinio/one.core-exp@0.6.1-beta-3-a1b2c3d
npm install @refinio/one.models-exp@14.1.0-beta-5-a1b2c3d
```

We only publish new versions, when there are changes in the respective package in a commit.
So it might be that a specific commit version is not available for a package, if that package was not changed in that commit.

If experimental packages have dependencies to other experimental packages in this monorepo, these dependencies are set to peer dependencies.
This means, they are not automatically installed when installing a package and need to be installed manually.
For example, if `one.models-exp` depends on `one.core-exp`, you need to install both packages.

Sometimes, there are issues when attempting to install a package that depends on another experimental package before installing that other package.
In that case, first install the dependency package, and then install the package you wanted to install originally.

This ensures that you can mix and match versions of the experimental packages as needed.
Using experimental packages, we assume that you know what you are doing.

### Usage in CI

When using experimental packages as dependencies in your own projects, you need to make sure that your CI environment is set up to authenticate against GitHub Packages.
We need to differentiate two cases here:
1. CI environment is GitHub Actions in the same organization (@refinio). 
   In this case, we can grant the repos access to the packages on the settings page of the package (For example for [one.models](https://github.com/orgs/refinio/packages/npm/one.models-exp/settings)).
   Here, we can add repositories that are allowed to access the package.
   Unfortunately, this has to be done for each package individually.
   Once access is granted, the `GITHUB_TOKEN` provided by GitHub Actions has access to the packages (see below how to use it).
2. CI environment is outside GitHub Actions or in a different organization.
   In this case, you need to provide a dedicated `SECRET` with a `GITHUB_TOKEN` that has access to the packages.
   This token can be created in the same way as described above for local development.

In both cases, configure the CI step that installs dependencies as follows (example for GitHub Actions using pnpm):

```yaml
    - name: Install dependencies
    run: pnpm install --frozen-lockfile
    env:
        # Replace with your token secret if not using GitHub Actions in the same organization
        GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```
This configuration assumes that your `.npmrc` is set up as described above to use the `GITHUB_TOKEN` environment variable for authentication.


## Development

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build
```

## Publishing Workflow

This monorepo automatically publishes packages to GitHub Packages on pushes to `main` and pull requests targeting `main`.

### How It Works

- **Version Format**: `base-version-commitHash` (e.g., `0.6.1-beta-3-a1b2c3d`)
- **Branch Tags**: Each branch gets a dist-tag (e.g., `main`, `pr-123`)
- **Smart Publishing**: Only changed packages are published
- **No Git Tags**: Versions are ephemeral and tied to commits, not git tags

### Publishing Trigger

On every push to `main` or PR to `main`:
1. GitHub Actions detects which packages changed
2. Builds all packages using Turborepo
3. Publishes only changed packages with `base-sha` version
4. Tags with normalized branch name

### Version Bumping

To bump the base version (the part before `-sha`):
1. Edit `package.json` in the respective package
2. Update the `version` field (e.g., `0.6.1-beta-3` → `0.6.2-beta-1`)
3. Commit and push

The next build will use the new base version with the commit hash appended.

## Repository Structure

```
one-experimental/
├── .github/
│   └── workflows/        # GitHub Actions workflows
├── packages/
│   ├── core-exp/        # @refinio/one.core-exp
│   └── models-exp/      # @refinio/one.models-exp
├── package.json          # Root package.json
├── pnpm-workspace.yaml   # pnpm workspace configuration
├── turbo.json           # Turborepo configuration
└── README.md
```

## Adding New Packages

To add additional packages to this monorepo while preserving their git history, see [ADDING_PACKAGES.md](./ADDING_PACKAGES.md) for a complete step-by-step guide.

## History Preservation

This monorepo was created by merging the following repositories while preserving their git histories:
- `https://github.com/juergengeck/one.core` → `packages/one.core-exp`
- `https://github.com/juergengeck/one.models` → `packages/one.models-exp`

## Adding New Packages

To add additional packages to this monorepo while preserving their git history, see [ADDING_PACKAGES.md](./ADDING_PACKAGES.md) for a complete step-by-step guide.
