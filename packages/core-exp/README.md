# Installation

Install the latest [node.js](https://nodejs.org/en/) at least **v10.0.0**

### To work on ONE itself

Clone the ONE directory from GitHub and run `npm install` inside the
installation  directory. For development and for testing you will also need to *globally* install
the latest versions of these packages:

```shell
npm -g install babel-eslint eslint eslint-plugin-flowtype flow-bin flow-remove-types mocha
```

For working with the code we recommend JetBrains' WebStorm IDE. On Windows we recommend
installing [git for Windows](https://git-scm.com/downloads) and [ConEmu](https://conemu.github.io/).

We recommend to install these packages with `-g` (globally) because we found that WebStorm's type
and property detection not infrequently includes types it finds in those packages when they are
installed under `./node_modules/`, even though it makes no sense. A ticket for this issue is still
open but has not seen any progress in a long time.

### To include ONE as npm package

Provided you have access to the private repository, in your `package.json` include

```json
"dependencies": {
    "one.core": "https://github.com/refinio/one.core.git"
}
```

and run `npm install`. If your target platform is not node.js go to `./node_modules/One/` and run
the build script as described bellow.

To use Flow types in your application you need to copy `./node_modules/One/flow-typed/one.core.js`
into the `./flow-typed/` directory (which contains global library definition files) of your own
project. **You need to add the Flow type definitions of any ONE object types for which you add
recipes to the disjoint union types.** Do this for

- `OneObjectTypeNames`  The string literals you use for your ONE object types
- `OneObjectTypes`      The actual object type definitions
- `OneVersionedObjectTypeNames` Same as `OneObjectTypeNames` but only for objects that have at
  least one rule with `isId: true`
- `OneVersionedObjectTypes`Same as `OneVersionedObjectTypeNames` but only for objects that have at
  least one rule with `isId: true`
- The type definitions for your own ONE object types. Example for an ImapAccount object that we
  use in a demo application:

```
declare type MailboxObj = {|
    type: 'Mailbox',
    account: SHA256Hash,
    name: string,
    uidValidity?: number,
    uidEmailBlobMap?: SHA256Hash,
    uidEmailMap?: SHA256Hash
|};
```

Note that all Flow types defined in such a library definition file are **global** and don't need
to be imported to be used. The `one.core.js` file provides only the types that the application
developer needs to modify, all others need to be imported via `import type` from ONE files.


# Building

There is a build script `build.js` in the project directory which

1. Copies the Flow-typed source code files to `lib/[filename].js.flow`
2. After stripping Flow type annotations saves code files to `lib/[filename].js`
3. For the given target platform (node.js, Browser, React Native) copies the appropriate system
folder from `src/[nodejs|browser|react-native]` to `lib/system/`

```
$ ./build.js

Usage: node build.js or ./build.js [node|browser|rn] [-f script.js]

Options:

  help       This usage text.

  Target:

  node       Build for node.js
  browser    Build for webbrowsers
  rn         Build for React Native

  The -f option is for processing source files individually, usually by a watcher process:

  -f relative/path/script.js

  Example for how to use it to build for the "node.js" target in a WebStorm watcher process that
  watches source files for changes and calls build.js when it detects a change:

  Program:   path/to/node (on Windows use flow-node.cmd and not flow.exe)
  Arguments: build.js -f $/FilePathRelativeToProjectRoot$ node
```

The build script runs automatically when this package is included via `package.json` and npm and
builds for node.js. If you want another system you have to go to `node_modules/One/` (assuming it
is installed into that directory) and run the build script again manually.


# Running Tests

To run the tests a) build all files for the correct environment (node.js or browser), b) on node.js
run `npm test`. To run the same tests on the browser "run" `./test/index.html` from WebStorm
(which launches a webserver). Make sure you first build the files in the `lib/` folder for
the respective platform because the tests run the files in there, not in `src/`.


# Documentation

API documentation is generated from JSDoc comments in the source code. To view it clone the
repository and open `./doc/index.html` (static pages, no webserver needed).

For a general introduction to **One** [go to `./doc/README.md`](./doc/README.md).

There is also an online version of the documentatiion available at https://docs.refinio.one/
that gets updated once per day.
