module.exports = {
    'root': true,
    // eslint recommended defaults can be found in [INSTALL_DIR]/eslint/conf/eslint.json
    'extends': [
        'eslint:recommended'//,
        //"plugin:flowtype/recommended"
    ],
    'parser': 'babel-eslint',
    'parserOptions': {
        'ecmaVersion': 6,
        'ecmaFeatures': {
            'impliedStrict': false,
            'arrowFunctions': true,
            'binaryLiterals': true,
            'blockBindings': true,
            'classes': false,  // NO WAY!
            'defaultParams': true,
            'destructuring': true,
            'forOf': true,
            'generators': true,
            'modules': false,  // turn on when moving to true ES 2015 modules
            'newTarget': true,
            'objectLiteralComputedProperties': true,
            'objectLiteralDuplicateProperties': false,
            'objectLiteralShorthandMethods': true,
            'objectLiteralShorthandProperties': true,
            'octalLiterals': false,
            'regexUFlag': true,
            'regexYFlag': true,
            'restParams': true,
            'spread': true,
            'superInFunctions': false,
            'templateStrings': true,
            'unicodeCodePointEscapes': true
        },
        'sourceType': 'module'
    },
    'env': {
        'es6': true,
        'mocha': true,
        'node': true,
        'browser': true
    },
    'plugins': [
        'flowtype'
    ],
    'rules': {
        // Flowtype rules
        'flowtype/boolean-style': ['error', 'boolean'],
        'flowtype/define-flow-type': 'warn',
        'flowtype/delimiter-dangle': 0,
        'flowtype/generic-spacing': ['error', 'never'],
        'flowtype/no-dupe-keys': 'error',
        'flowtype/no-weak-types': 0,
        'flowtype/require-parameter-type': ['off', {'excludeArrowFunctions': 'expressionsOnly'}],
        'flowtype/require-return-type': ['off', {'excludeArrowFunctions': 'expressionsOnly'}],
        'flowtype/require-valid-file-annotation': 0,
        'flowtype/semi': 'error',
        'flowtype/space-after-type-colon': ['error', 'always'],
        'flowtype/space-before-generic-bracket': ['error', 'never'],
        'flowtype/space-before-type-colon': ['error', 'never'],
        'flowtype/type-id-match': 0,
        'flowtype/union-intersection-spacing': ['error', 'always'],
        'flowtype/use-flow-type': 'warn',
        'flowtype/valid-syntax': 'warn',

        // eslint rules
        'array-bracket-newline': 'off',  // enforce line breaks after opening and before closing
                                           // array brackets
        'array-callback-return': 'error',  // Enforces return statements in callbacks of array's
                                           // methods
        'arrow-parens': ['warn', 'as-needed'],  // Require parens in arrow function arguments
        'accessor-pairs': ['off', {'setWithoutGet': true, 'getWithoutSet': false}],  // Enforces
                                                                                     // getter/setter
                                                                                     // pairs in
                                                                                     // objects
        'arrow-spacing': ['error', {'before': true, 'after': true}],  // Require space before/after
                                                                      // arrow functions arrow
        'brace-style': ['error', '1tbs', {'allowSingleLine': false}],
        'camelcase': ['error', {'properties': 'never'}],
        'consistent-this': ['error', 'self'],
        'comma-dangle': ['error', 'never'],
        'comma-style': ['error', 'last'],
        'curly': ['error', 'all'],  // Require optional curly braces when a block contains only one
                                    // statement after if, else, while, etc.
        'dot-location': ['error', 'property'],  // Enforce newline before and after dot
        'dot-notation': ['warn', {'allowKeywords': true}],  // "allowPattern": "^[a-z]+(_[a-z]+)+$"
        'eol-last': 'error',
        'eqeqeq': 'error',  // Require === and !==
        'for-direction': 'error',  // Enforce “for” loop update clause moving the counter in the
                                   // right direction
        'generator-star-spacing': ['error', {'before': false, 'after': true}],
        'global-require': 'error',  // Disallow require() outside of the top-level module scope
        'indent': ['off', 4, {'SwitchCase': 1, 'MemberExpression': 0}],
        'key-spacing': ['error', {'beforeColon': false, 'afterColon': true}],
        'keyword-spacing': 'error',
        'max-nested-callbacks': ['warn', 4],
        'newline-before-return': 'off',  // Require newline before return statement
        'no-alert': 'error',
        'no-await-in-loop': 'error',  // Disallow await inside of loops
        'no-buffer-constructor': 'error',  // disallow use of the Buffer() constructor
        'no-caller': 'error',  // Disallow Use of caller/callee
        'no-case-declarations': 'error',  // Disallow lexical declarations in case/default clauses
        'no-compare-neg-zero': 'error',  // disallow comparing against -0
        'no-cond-assign': 'error',  // Disallow assignment in conditional statements
        'no-confusing-arrow': 'off',  // Disallow arrow functions where they could be
        // confused with comparisons
        'no-const-assign': 'error',  // Disallow modifying variables that are declared using const
        'no-constant-condition': 'error',  // Disallow use of constant expressions in conditions
        'no-control-regex': 'error',  // Disallow controls characters in regular expressions
        'no-debugger': 'error',  // Disallow "debugger" statement
        'no-dupe-keys': 'error',  // Disallow duplicate keys
        'no-duplicate-case': 'error',  // Rule to disallow a duplicate case label
        'no-duplicate-imports': 'error',  // Disallow duplicate imports
        'no-empty': 'error',  // Disallow empty block statements
        'no-empty-character-class': 'error',  // Disallow empty character classes
        'no-empty-function': 'off',  // Disallow empty functions
        'no-eq-null': 'error',
        'no-ex-assign': 'error',  // Disallow assigning to the exception in a catch block
        'no-extra-parens': ['off', 'all', {'nestedBinaryExpressions': false}],
        'no-extra-semi': 'error',  // Disallow unnecessary semicolons
        'no-func-assign': 'error',  // Disallow overwriting functions written as function
                                    // declarations
        'no-global-assign': 'error',  // Disallow assignment to native objects or read-only global
                                      // variables
        'no-invalid-this': 'error',  // Disallow this keywords outside of classes or class-like
                                     // objects
        'no-irregular-whitespace': 'error',  // Disallow irregular whitespace outside of strings
                                             // and comments
        'no-lonely-if': 'error',
        'no-mixed-operators': 'error',  // Disallow mixes of different operators
        'no-mixed-spaces-and-tabs': 'error',
        'no-multi-spaces': ['error', {'ignoreEOLComments': true}],
        'no-negated-condition': 'error',
        'no-negated-in-lhs': 'error',  // Disallow negation of the left operand of an in expression
        'no-new-symbol': 'error',  // Disallow Symbol Constructor
        'no-obj-calls': 'error',  // Disallow the use of object properties of the global object
                                  // (Math and JSON) as functions
        'no-param-reassign': 'off',  // Disallow reassignment of function parameters
        'no-path-concat': 'error',  // Disallow string concatenation when using _dirname and
                                    // _filename
        'no-redeclare': 'error',  // Disallow redeclaring variables
        'no-return-await': 'error',  // Disallows unnecessary return await
        'no-self-assign': 'error',  // Disallow Self Assignment
        'no-self-compare': 'error',
        'no-sync': 'error',
        'no-tabs': 'error',  // Disallow tabs in file
        'no-template-curly-in-string': 'error',  // Disallow template literal placeholder syntax in
                                                 // regular strings
        'no-trailing-spaces': 'error',
        'no-throw-literal': 'error',
        'no-undef': 'error',  // Disallow Undeclared Variables
        'no-underscore-dangle': 'off',
        'no-unexpected-multiline': 'error',  // Avoid code that looks like two expressions but is
                                             // actually one
        'no-unreachable': 'error',  // Disallow unreachable statements after a return, throw,
                                    // continue, or break statement
        'no-unsafe-finally': 'error',  // Disallow control flow statements in finally blocks
        'no-unsafe-negation': 'error',  // Disallow negating the left operand of relational
                                        // operators
        'no-unused-vars': [
            'warn',
            {
                'vars': 'all',
                'args': 'none',
                'caughtErrorsIgnorePattern': '^ignore'
            }
        ],
        'no-useless-call': 'warn',  // Disallow unnecessary .call() and .apply()
        'no-useless-computed-key': 'error',  // Disallow unnecessary computed property keys on
                                             // objects
        'no-useless-concat': 'error',  // Disallow unncessary concatenation of strings
        'no-useless-escape': 'error',  // Disallow unnecessary escape usage
        'no-useless-rename': 'error',  // Disallow renaming import, export, and destructured
                                       // assignments to the same name
        'no-var': 'error',  // Disallow "var" to declare variables
        'no-whitespace-before-property': 'error',  // Disallow whitespace before properties
        'operator-linebreak': ['error', 'after'],
        'padded-blocks': ['off', 'never'],
        'prefer-arrow-callback': 'error',  // Suggest using arrow functions as callbacks
        'prefer-const': 'error',  // Prefer "const" over "let" for constant variables
        'prefer-promise-reject-errors': 'error',  // require using Error objects as Promise
                                                  // rejection reasons
        'prefer-reflect': 'off',  // Suggest using Reflect methods where applicable
        'prefer-rest-params': 'error',  // Suggest using the rest parameters instead of arguments
        'prefer-spread': 'error',  // Suggest using of the spread operator instead of .apply()
        'quotes': ['error', 'single'],
        'radix': 'error',
        'require-await': 'warn',  // Disallow async functions which have no await expression
        'require-yield': 'error',
        'require-jsdoc': 'error',  // Require JSDoc comment
        'semi': ['error', 'always'],
        'spaced-comment': ['off', 'always'],
        'space-before-blocks': ['error', 'always'],
        'space-before-function-paren': ['error', 'always'],
        'space-in-parens': ['error', 'never'],
        'space-infix-ops': 'error',  // Require spaces around infix operators
        'space-unary-ops': ['error', {'words': true, 'nonwords': false}],
        'strict': ['off', 'global'],  // Turned off to make it work in the Flow context
        'switch-colon-spacing': ['error', {'after': true, 'before': false}],
        'template-curly-spacing': 'error',  // Enforce Usage of Spacing in Template Strings
        'unicode-bom': 'error',  // Require or disallow the Unicode Byte Order Mark
        'use-isnan': 'error'  // Disallow comparisons with the value NaN
        //"valid-jsdoc": ["error", {
        //    "requireParamDescription": false,
        //    "requireReturnDescription": false,
        //    "prefer": {"return": "returns"},
        //    "requireReturn": false,
        //    "preferType": {
        //        "String": "string",
        //        "Number": "number",
        //        "Boolean": "boolean",
        //        "object": "Object"
        //    }
        //}]
    },
    'settings': {
        'flowtype': {
            'onlyFilesWithFlowAnnotation': false
        }
    }
};
