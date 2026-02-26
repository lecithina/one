/**
 * @author Arne Küderke <a.kuederle@gmail.com>
 * @copyright REFINIO GmbH 2025
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

// TODO: Update all docstrings, add note that most of the reading interactions are now sync as they use the new RN bridgeless mode
// we still wrap them in async functions for consistent api with other platforms

/*
 * NOTE ABOUT ERRORS AND PROMISE STYLE (promise.catch instead of try/catch)
 *
 * Low-level functions for file-access don't throw standard Javascript errors, they throw
 * node.js SYSTEM errors. Ref.: https://nodejs.org/api/errors.html#errors_system_errors
 *
 * When calling node.js fs methods we use .catch() instead of try/catch because
 *
 * 1. Only the former manages to enable async. stack trace creation (a feature available in
 *    recent node.js/V8)
 * 2. We also need to throw a createError(err) to get the stack trace. The one we get from node.js
 *    does not have it. Our createError() method always creates a createError.
 *
 * Follow https://bugs.chromium.org/p/v8/issues/detail?id=9443
 */

import { File, Paths, Directory, FileHandle } from 'expo-file-system';

import {createError} from '@refinio/one.core/lib/errors.js';
import type {HashTypes, Instance} from '@refinio/one.core/lib/recipes.js';
import type {
    FileCreationStatus,
    InitStorageOptions,
    StorageDirTypes
} from '@refinio/one.core/lib/storage-base-common.js';
import {CREATION_STATUS, STORAGE} from '@refinio/one.core/lib/storage-base-common.js';
import {getTypeFromMicrodata} from '@refinio/one.core/lib/util/object.js';
import {isInteger, isString} from '@refinio/one.core/lib/util/type-checks-basic.js';
import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';
import {isHash} from '@refinio/one.core/lib/util/type-checks.js';
import {DEFAULT_STORAGE_LOCATION, getBaseDirOrName, setBaseDirOrName} from '@refinio/one.core/lib/system/storage-base.js';
import {getArrayBuffer} from '@refinio/one.core/lib/util/buffer.js';

/**
 * Points to the subdirectories used to store data. The initStorage() method sets the concrete
 * values and prepends the parent directory received from the outside.
 * ```
 *   objects: '',
 *   tmp: '',
 *   rmaps: '',
 *   vheads: '',
 *   acache: '',
 *   private: ''
 * ```
 * @private
 * @type {object}
 */
const STORAGE_DIRS = Object.values(STORAGE).reduce(
    (accumulator, type) => {
        accumulator[type] = '';
        return accumulator;
    },
    {} as Record<StorageDirTypes, string>
);

/**
 * This is a somewhat arbitrary cutoff for the number of hash characters used to locate a
 * subdirectory for the given object file. The absolute maximum of course would be 64,
 * which would give every single file its own directory. Since we pre-create all subdirectories
 * and since having too many subdirectories with too few file in them makes no practical sense
 * we place a practical limit. Note that since the first `SUB_DIR_LVL` characters of each SHA-256
 * hex hash string are used to locate the subdirectory the number of subdirectories is
 * 16**SUB_DIR_LVL. If the first 4 characters are used that will be 65,536 subdirectories. ANy
 * value higher than that - the next one being 1,048,576 - is too much for all practical purposes.
 * @see SUB_DIR_LVL
 * @private
 * @type {number}
 */
const MAX_LEVELS = 4;

/**
 * This variable is set to the value of the initInstance() option property `nHashCharsForSubDirs`
 * to remember it for this session.
 * In "object" storage, the first `n` characters of o files name - a hexadecimal SHA-256 hash
 * string - are used to locate the file in a subdirectory of that name. For example, if a file
 * name (hash) starts with "0fe123...." and n=2, then the file will be located not in directory
 * `objects/` but in directory `objects/0f/`. This hierarchical storage option is only offered on
 * *some* platforms.
 * @see MAX_LEVELS
 * @private
 * @type {number}
 */
let SUB_DIR_LVL = 0;

/**
 * @internal
 * @param path The full file:// URI path
 */
export function expoFileFromUri(path: string): File {
    // Pass full URI directly - splitting by '/' and filtering breaks file:// protocol
    return new File(path)
}

/**
 * @internal
 * @param path The full file:// URI path
 */
export function expoDirectoryFromUri(path: string): Directory {
    // Pass full URI directly - splitting by '/' and filtering breaks file:// protocol
    return new Directory(path)
}


/**
 * @static
 * @param {StorageDirTypes} type
 * @returns {string} Returns the storage directory for the given storage type
 * @throws {Error} Throws an error if the database has not yet been initialized
 */
export function getStorageDirForFileType(type: StorageDirTypes): string {
    if (STORAGE_DIRS.objects === '') {
        throw createError('SB-NO-INIT2');
    }

    return STORAGE_DIRS[type];
}

/**
 * @private
 * @param {string} file - The file or directory with the full path or a path relative to
 * whatever the current base directory is.
 * @returns {Promise<boolean>}
 */
async function fileExists(file: string): Promise<boolean> {
    // See the note at the top about the use of .catch()
    return expoFileFromUri(file).exists
}


async function directoryExists(directory: string): Promise<boolean> {
    return expoDirectoryFromUri(directory).exists;
}

/**
 * USES MODULE-LEVEL VARIABLE `STORAGE_DIRS` (because all functions do anyway and are impure)
 * @private
 * @param {number} levels - The number from instanceInit property `nHashCharsForSubDirs` (see there)
 * @returns {Promise<undefined>}
 */
async function createStorageDirs(levels: number): Promise<void> {
    await Promise.all(
        Object.values(STORAGE_DIRS).map(dir =>
            expoDirectoryFromUri(dir).create({
                intermediates: true,
                idempotent: true
            })
        )
    );

    if (levels === 0) {
        return;
    }

    if (levels > MAX_LEVELS || levels < 0) {
        throw createError('SB-CRLVL1', {max: MAX_LEVELS, val: levels});
    }

    SUB_DIR_LVL = levels;

    for (let i = 0; i < 16 ** levels; i++) {
        // eslint-disable-next-line no-await-in-loop
        new Directory(expoDirectoryFromUri(STORAGE_DIRS.objects), i.toString(16).padStart(levels, '0'))
        .create({
            intermediates: true,
            idempotent: true
        })}
}

/**
 * This function is necessary because "objects" storage can be configured to have a variable
 * number of subdirectories to store hash-named object files in based on the first n characters
 * of their hash (name). If this feature is not used then the path to the file is more simple.
 * @static
 * @async
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {string}
 */
export function normalizeFilename(
    filename: string,
    type: StorageDirTypes = STORAGE.OBJECTS
): string {
    if (STORAGE_DIRS.objects === '') {
        // Storage has not been initialized, so we don't have a directory
        throw createError('SB-NORM-FN1');
    }

    return type === STORAGE.OBJECTS && SUB_DIR_LVL > 0
        ? Paths.join(STORAGE_DIRS[type], filename.substring(0, SUB_DIR_LVL), filename)
        : Paths.join(STORAGE_DIRS[type], filename);
}

function iGetBaseDirOrName(): string {
    return toFullExpoPath(getBaseDirOrName());
}

/**
 * The node.js specific storage initialization involves creation of the given directory if it
 * does not exist yet (but this is not recursive so the parent directory has to already exist).
 *
 * **Note:**
 * The `directory` parameter is declared as "optional" even though it is not because this
 * platform-specific implementation of this method is only one implementation and others don't
 * require a parameter. An application using ONE with types might get errors depending on
 * which platform specific version is in `lib/system/` so we need to keep the APIs of the
 * different platform files synchronized. That means no static typing, but there is a runtime
 * check anyway.
 * @static
 * @async
 * @param {object} options
 * @param {SHA256IdHash} options.instanceIdHash
 * @param {boolean} [options.wipeStorage=false] - If `true` **all files in storage will be
 * deleted** when the instance is initialized. All files means *every single file*. Storage is
 * wiped clean.
 * @param {string} [options.name] - Platform dependent optional identifier of the storage location.
 * One platform where the file system is used, such as node.js, this is a directory. In browsers
 * this is the name component of the IndexedDB database (the other component is the instance ID
 * hash).
 * If this is a directory, **independent of the platform always use "/" as path component
 * separator here.** *(We have to be flexible handling paths we get from the system, but we have
 * to standardize the paths we use in our cross-platform code.)*
 * @param {number} [options.nHashCharsForSubDirs=0] - In "object" storage, the first `n`
 * characters of o files name - a hexadecimal SHA-256 hash string - are used to locate the file in
 * a subdirectory of that name. For example, if a file name (hash) starts with "0fe123...." and
 * n=2, then the file will be located not in directory `objects/` but in directory
 * `objects/0f/`. This hierarchical storage option is only offered on *some* platforms. When
 * this option has a number higher than 0 on a platform that does not support it an error is thrown.
 * @param {boolean} [options.encryptStorage=false] - **Only if the platform supports it.**
 * If set to `true` all items in all storage spaces are encrypted. Storage space "private" is
 * always encrypted.
 * @param {string|null} [options.secretForStorageKey] - This secret is used to derive a key to be
 * used to en- and decrypt all items in all storage spaces, or only the ones in "private",
 * depending on the value of `encryptStorage`.
 * @returns {Promise<undefined>}
 * @throws {Error} Throws an `Error` if the first parameter is not a hash
 */
export async function initStorage({
    instanceIdHash,
    wipeStorage = false,
    name,
    nHashCharsForSubDirs = 0,
    encryptStorage = false,
    secretForStorageKey // eslint-disable-line @typescript-eslint/no-unused-vars
}: InitStorageOptions): Promise<void> {
    if (encryptStorage) {
        throw createError('SB-INIT5');
    }
    
    setBaseDirOrName(name);

    const instanceDir = Paths.join(iGetBaseDirOrName(), instanceIdHash);

    // Prepend the given directory to the already chosen subdirectory names. The storage space
    // for BLOBs is shared across all instances, all others are per Instance ID hash.
    // NOTE: We use the existing object already assigned to STORAGE_DIRS instead of assigning a
    // new object deliberately to avoid problems with other modules' imports of that
    // object reference.
    for (const key of Object.keys(STORAGE_DIRS)) {
        STORAGE_DIRS[key as keyof typeof STORAGE_DIRS] = Paths.join(instanceDir, key);
    }

    // Assumption: If the instance directory exists then the entire directory structure exists.
    // There will be a crash if there is one missing, but that is okay - there is no way to
    // deal with randomly missing essential files. If we dealt with such a problem silently we
    // might miss an issue of accidental file deletion!
    const instanceExists = await directoryExists(instanceDir);

    if (instanceExists && wipeStorage) {
        expoDirectoryFromUri(instanceDir).delete();
    }

    if (!instanceExists || wipeStorage) {
        await createStorageDirs(nHashCharsForSubDirs);
    }
}

function toFullExpoPath(path: string): string {
    return Paths.join(Paths.document.uri, path);
}

/**
 * @static
 * @returns {undefined}
 */
export function closeStorage(): void {
    for (const key of Object.keys(STORAGE_DIRS)) {
        STORAGE_DIRS[key as keyof typeof STORAGE_DIRS] = '';
    }
}

/**
 * Deletes the storage folder by the given instanceIdHash if it exists.
 * @static
 * @async
 * @param {SHA256IdHash<Instance>} instanceIdHash
 * @returns {Promise<void>}
 */
export async function deleteStorage(instanceIdHash: SHA256IdHash<Instance>): Promise<void> {
    // This check added to prevent rm() below from removing something it shouldn't.
    if (!isHash(instanceIdHash)) {
        throw createError('SB-DELST1', {instanceIdHash});
    }

    const directoryPath = iGetBaseDirOrName() ?? toFullExpoPath(DEFAULT_STORAGE_LOCATION);

    const storage = await doesStorageExist(instanceIdHash);

    if (!storage) {
        return;
    }

    const instanceDir = Paths.join(Paths.normalize(directoryPath), instanceIdHash);

    return expoDirectoryFromUri(instanceDir).delete();
}

/**
 * Checks if the instance exists or not.
 * @static
 * @async
 * @param {SHA256IdHash<Instance>} instanceIdHash
 * @returns {Promise<boolean>}
 */
export async function doesStorageExist(instanceIdHash: SHA256IdHash<Instance>): Promise<boolean> {
    const instanceDir = Paths.join(iGetBaseDirOrName(), instanceIdHash);
    return await directoryExists(instanceDir);
}

/**
 * Promisified version of node.js method fs.readFile(). `ENOENT` errors are normalized to
 * `FileNotFound`.
 * @static
 * @async
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<string>} Resolves with a string. The promise is rejected if the file does
 * not exist.
 * @throws {Error} Rejects with an `Error` if no filename is given
 * @throws {Error} Rejects with an Error object whose name property is set to `FileNotFoundError`
 * if the file cannot be found
 */
export async function readUTF8TextFile(
    filename: string,
    type: StorageDirTypes = STORAGE.OBJECTS
): Promise<string> {
    if (filename === undefined) {
        throw createError('SB-READ1');
    }
    const file = expoFileFromUri(normalizeFilename(filename, type))
    if (!file.exists) {
        throw createError('SB-READ2', {name: 'FileNotFoundError', filename, type});
    }
    try {
        return await expoFileFromUri(normalizeFilename(filename, type)).text()
    } catch (error) {
        throw createError('SB-READ', error);
    }
}

/**
 * Read *a section* of the given UTF-8 encoded file as string. If the file has a bOM the offset
 * will be off. If a UTF-8 character used in the file uses more than one byte the offset will be
 * off. That is why unless you calculate the byte offset yourself the byte offset only matches the
 * character offset in the Javascript string representation of the file contents if the file
 * only contains characters from the ASCII-compatible section of UTF-8 codes.
 * @static
 * @async
 * @param {string} filename
 * @param {number} offset - **Byte*** offset: Where to start reading the UTF-8 encoded file. If the
 * offset is negative it is counted backwards from the end of the file. If the offset is
 * negative it is counted backwards from the end of the file.
 * @param {number} length - **Byte** length: How many bytes to read starting at the given offset
 * (always forward).
 * @returns {Promise<string>} - Returns the given section converted to a Javascript string
 * @param {StorageDirTypes} [type='objects']
 * @throws {Error} Throws an `Error` if a parameter is missing
 * @throws {Error} Throws an Error whose name property is set to `FileNotFoundError` if the file
 * cannot be found
 */
export async function readTextFileSection(
    filename: string,
    offset: number,
    length: number,
    type: StorageDirTypes = STORAGE.OBJECTS
): Promise<string> {
    if (!isString(filename) || !isInteger(offset) || !isInteger(length)) {
        throw createError('SB-RASEC1', {filename, type, offset, length});
    }

    const fullPath = normalizeFilename(filename, type);
    const file = expoFileFromUri(fullPath)

    if (!file.exists) {
        throw createError('SB-RASEC2', {
            name: 'FileNotFoundError',
            filename,
            type,
            offset,
            length
        });
    }

    const size = file.size

    if (offset < 0) {
        if (-offset < length) {
            throw createError('SB-RASEC3', {filename, type, offset, length});
        }

        if (-offset > size) {
            throw createError('SB-RASEC4', {filename, type, offset, length, size: size});
        }
    } else if (offset + length > size) {
        throw createError('SB-RASEC5', {filename, type, offset, length, size: size});
    }

    return file.slice(offset, offset + length +1).text()
}

/**
 * **Note that existing files will NOT be overwritten!** That is because this function is
 * made for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 * @static
 * @async
 * @param {string} contents
 * @param {string} filename - Plain filename relative to STORAGE_DIRS
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists).
 * @throws {Error} Throws an `Error` if no filename and/or no contents is given
 */
export async function writeUTF8TextFile(
    contents: string,
    filename: string,
    type: StorageDirTypes = STORAGE.OBJECTS
): Promise<FileCreationStatus> {
    if (contents === undefined) {
        throw createError('SB-WRITE1');
    }

    if (filename === undefined) {
        throw createError('SB-WRITE2');
    }

    const fullPath = normalizeFilename(filename, type);
    const file = expoFileFromUri(fullPath)
    if (file.exists) {
        return CREATION_STATUS.EXISTS;
    }

    // @ts-ignore
    // TODO: There is a bug in expo-file-system types.
    // The types suggest that write should have a second argument which is wrong
    file.write(contents)

    return CREATION_STATUS.NEW
}

/**
 * **Note that existing files will be overwritten!**
 * @static
 * @async
 * @param {string} contents
 * @param {string} filename - Plain filename relative to STORAGE_DIRS
 * @param {('vheads'|'rmaps')} type
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 * @throws {Error} Throws an `Error` if no filename and/or no contents is given, or if the 3rd
 * parameter is not "rmaps" or "vheads"
 */
export async function writeUTF8SystemMapFile(
    contents: string,
    filename: string,
    type: typeof STORAGE.RMAPS | typeof STORAGE.VHEADS
): Promise<FileCreationStatus> {
    if (contents === undefined) {
        throw createError('SB-WRITEM1');
    }

    if (filename === undefined) {
        throw createError('SB-WRITEM2');
    }

    if (type !== STORAGE.RMAPS && type !== STORAGE.VHEADS) {
        throw createError('SB-WRITEM3', {type});
    }

    const file = expoFileFromUri(Paths.join(STORAGE_DIRS[type], filename))
    try {
        // @ts-ignore
        // // TODO: There is a bug in expo-file-system types.
        // // The types suggest that write should have a second argument which is wrong// Expo seems to overwrite the file by default...
        file.write(contents)
    } catch (error) {
        throw createError('SB-WRITEM', error);
    }
    return  CREATION_STATUS.NEW
}

/**
 * **This function is reserved for system internal version-map and reverse-map files.**
 * @see {@link
 *     system/storage-base.module:ts.writeUTF8TextFile|system/storage-base.writeUTF8TextFile}
 * @static
 * @async
 * @param {string} contents
 * @param {string} filename - Plain filename without directory
 * @param {('vheads'|'rmaps')} type
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method
 * @throws {Error} Throws an `Error` if no filename and/or no contents is given, or if the 3rd
 * parameter is not "rmaps" or "vheads"
 */
export async function appendUTF8SystemMapFile(
    contents: string,
    filename: string,
    type: typeof STORAGE.RMAPS | typeof STORAGE.VHEADS
): Promise<FileCreationStatus> {
    if (contents === undefined) {
        throw createError('SB-APPEND1');
    }

    if (filename === undefined) {
        throw createError('SB-APPEND2');
    }

    if (type !== STORAGE.RMAPS && type !== STORAGE.VHEADS) {
        throw createError('SB-APPEND3', {type});
    }

    const file = expoFileFromUri(Paths.join(STORAGE_DIRS[type], filename));

    if (!file.exists) {
        // If the file does not exist, we simply write the content.
        try {
            // @ts-ignore
            // TODO: There is a bug in expo-file-system types.
            // The types suggest that write should have a second argument which is wrong{
            file.write(contents)
        } catch (err) {
            throw createError('SB-APPEND4', err);
        }
        return CREATION_STATUS.NEW
    }

    // If we need to append the file, we need to manually convert the content to bytes
    // as expo file system only provides append functionality for the byte interface
    const contentAsBytes = new TextEncoder().encode(contents)

    let fh: FileHandle | undefined
    try {
        fh = file.open()
        // Seek to the end of the file to append
        fh.offset = file.size
        fh.writeBytes(contentAsBytes)
    } catch (err) {
        throw createError('SB-APPEND5', err);
    } finally {
        fh?.close()
    }

    // We still return NEW, eventhough we appended (see docstring)
    return CREATION_STATUS.NEW
}

/**
 * Reads a binary file from storage space "private". Storage encryption is ignored, the raw file is
 * returned.
 *
 * On node.js the file's contents always is returned as `ArrayBuffer`, even if it is a UTF-8 text
 * file.
 * @static
 * @async
 * @param {string} filename
 * @returns {Promise<ArrayBuffer>}
 */
export async function readPrivateBinaryRaw(filename: string): Promise<ArrayBuffer> {
    if (!isString(filename)) {
        throw createError('SB-RPBR1', {filename});
    }

    const file = expoFileFromUri(normalizeFilename(filename, STORAGE.PRIVATE))
    if (!file.exists) {
        throw createError('SB-RPBR3', {
            name: 'FileNotFoundError',
            filename,
            type: STORAGE.PRIVATE
        });
    }

    try {
        return file.arrayBuffer()
    } catch (err) {
        throw createError('SB-RPBR2', {err, filename});
    }
}

/**
 * Write a binary file from storage space "private". Storage encryption is ignored, the raw
 * ArrayBuffer is written. If the file already exists the promise is rejected with an Error.
 * @static
 * @async
 * @param {string} filename
 * @param {ArrayBufferLike | Uint8Array} contents
 * @returns {Promise<void>}
 */
export async function writePrivateBinaryRaw(
    filename: string,
    contents: ArrayBufferLike | Uint8Array
): Promise<void> {
    if (
        !(
            contents instanceof ArrayBuffer ||
            contents instanceof SharedArrayBuffer ||
            contents instanceof Uint8Array
        )
    ) {
        throw createError('SB-WPBR1', {type: typeof contents, filename});
    }

    if (!isString(filename)) {
        throw createError('SB-WPBR2', filename);
    }

    const file = expoFileFromUri(normalizeFilename(filename, STORAGE.PRIVATE))
    if (file.exists) {
        // Only in "objects" storage, where the filename is the hash of the contents,
        // can this be ignored. Here, overwriting existing files is a problem.
        throw createError('SB-WPBR3', {filename});
    }

    const contentAsBytes = new Uint8Array(getArrayBuffer(contents));

    let fh: FileHandle | undefined
    try {
        // Create the file first since expo-file-system's open() requires the file to exist
        // @ts-ignore - expo-file-system types incorrectly require second argument
        file.write('');

        fh = file.open()
        fh.offset = 0;  // Start from beginning to overwrite the empty content
        fh.writeBytes(contentAsBytes)
    } catch (err) {
        throw createError('SB-WPBR4', {err, filename});
    } finally {
        fh?.close()
    }
}

/**
 * This function supports the higher-level storage function that determines a stored files type.
 * By default, the first 100 bytes are interpreted as UTF-8 characters and returned, but starting
 * position as well as the number of bytes can be adjusted.
 * If the function reads less than `length` characters it just returns what it was able to get
 * without raising an exception. If the file was shorter so be it, in the context of our main use
 * case, which is to get the beginning of the microdata string of a ONE object in storage to
 * determine the type, this is not an error condition.
 * Note that we assume that each character is 1 byte. Multibyte chars are not supported.
 * @privat
 * @static
 * @async
 * @param {string} filename
 * @param {number} [position=0]
 * @param {number} [length=100]
 * @returns {Promise<string>} Returns length characters of the contents of the given file.
 * @throws {Error} Throws an `Error` if no filename is given
 * @throws {Error} Throws an Error object whose name property is set to `FileNotFoundError` if the
 * file cannot be found
 */
function getNCharacters(
    filename: string,
    position: number = 0,
    length: number = 256
): Promise<string> {
    if (filename === undefined) {
        throw createError('SB-GETN1');
    }
    
    const file = expoFileFromUri(normalizeFilename(filename))
    return file.slice(position, position + length + 1).text()
}

/**
 * @static
 * @async
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<boolean>}
 * @throws {Error} Throws an `Error` if no filename is given
 */
export async function exists(
    filename: string,
    type: StorageDirTypes = STORAGE.OBJECTS
): Promise<boolean> {
    if (filename === undefined) {
        throw createError('SB-EXISTS');
    }

    return await fileExists(normalizeFilename(filename, type));
}

/**
 * Uses node.js "fs.promises.stat" and the "size" property on the Stat object to get the file size.
 * @static
 * @async
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<number>}
 * @throws {Error} Throws an `Error` if no filename is given
 */
export async function fileSize(
    filename: string,
    type: StorageDirTypes = STORAGE.OBJECTS
): Promise<number> {
    if (filename === undefined) {
        throw createError('SB-FSIZE1');
    }

    const file = expoFileFromUri(normalizeFilename(filename, type))
    if (!file.exists) {
        throw createError('SB-FSIZE2', {name: 'FileNotFoundError', filename, type});
    }
    return file.size;
}

function isExpoDirObj(obj: File | Directory): obj is Directory {
    return !("creationTime" in obj)
}

/**
 * @static
 * @async
 * @returns {Promise<SHA256Hash[]>}
 */
export async function listAllObjectHashes(): Promise<Array<SHA256Hash<HashTypes> | SHA256IdHash>> {
    const dir = expoDirectoryFromUri(STORAGE_DIRS.objects)

    if (SUB_DIR_LVL === 0) {
        return dir.list().map((f) => f.name as SHA256Hash<HashTypes>)
    }

    // TODO: Is this correct? Shouldn't this read multiple levels recursivly?
    //       Here we are reading just 1
    const files = (
        dir
        .list()
        .filter(isExpoDirObj)
        .flatMap((subdir) => subdir.list().map((f) => f.name as SHA256Hash<HashTypes>))
        )


    return files;
}

/**
 * @static
 * @async
 * @returns {Promise<SHA256IdHash[]>}
 */
export async function listAllIdHashes(): Promise<SHA256IdHash[]> {
    return expoDirectoryFromUri(STORAGE_DIRS[STORAGE.VHEADS]).list().map((f) => f.name as SHA256IdHash)
}

/**
 * @static
 * @async
 * @param {string} [prefix]
 * @returns {Promise<string[]>}
 */
export async function listAllReverseMapNames(prefix?: string): Promise<string[]> {
    const files = expoDirectoryFromUri(STORAGE_DIRS[STORAGE.RMAPS]).list().map((f) => f.name)
    return isString(prefix) ? files.filter(file => file.startsWith(prefix)) : files;
}

/**
 * Reads the first 100 characters of the given object and returns its type. If it is not a ONE
 * object it simply returns "BLOB".
 * @static
 * @async
 * @param {(SHA256Hash|SHA256IdHash)} hash - Hash identifying a ONE object in storage
 * @returns {Promise<string|'BLOB'>} The type string of the given microdata object, or 'BLOB'
 * if the given string does not look like ONE object microdata
 */
export async function getFileType(hash: SHA256Hash<HashTypes> | SHA256IdHash): Promise<string> {
    let firstChars;

    try {
        firstChars = await getNCharacters(hash);
    } catch (err) {
        if (err.code === 'SB-RD-NOSTR') {
            return 'BLOB';
        }

        throw err;
    }

    return getTypeFromMicrodata(firstChars);
}

/**
 * @static
 * @async
 * @param {string} _oldSecret
 * @param {string} _newSecret
 * @returns {Promise<void>}
 */
export async function changeStoragePassword(_oldSecret: string, _newSecret: string): Promise<void> {
    // This platform does not support storage encryption, so there is nothing to do.
    return;
}
