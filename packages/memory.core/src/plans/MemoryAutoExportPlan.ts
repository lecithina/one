/**
 * MemoryAutoExportPlan - Automatic export of memories to safe locations
 *
 * Exports memories as portable HTML documents to directories that survive
 * "Delete all App Data" operations. Each export includes:
 * - Signed content (Ed25519 signature)
 * - Author information
 * - Last update timestamp
 * - Object hash
 * - Verifiable Credential (W3C format)
 *
 * Triggered automatically on memory creation/update.
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { Memory } from '../types/Memory.js';
import type { MemoryExportPlan, ExportOptions } from './MemoryExportPlan.js';

/**
 * Verifiable Credential (W3C format) - simplified interface
 */
interface VerifiableCredential {
    '@context': string[];
    type: string[];
    issuer: string;
    issuanceDate: string;
    credentialSubject: {
        id: string;
        type: string;
        memoryHash: string;
        memoryTitle: string;
        author: string;
        [key: string]: unknown;
    };
    proof?: {
        type: string;
        created: string;
        proofPurpose: string;
        verificationMethod: string;
        proofValue: string;
    };
}

/**
 * Export metadata embedded in HTML
 */
export interface ExportMetadata {
    /** Memory object hash */
    hash: string;
    /** Memory ID hash */
    idHash: string;
    /** Author person ID */
    author: string;
    /** Author display name (if available) */
    authorName?: string;
    /** Export timestamp */
    exportedAt: number;
    /** Last update timestamp (from version map or export time) */
    lastUpdate: number;
    /** Verifiable Credential in W3C format */
    verifiableCredential?: VerifiableCredential;
}

/**
 * Export result for a single directory
 */
export interface DirectoryExportResult {
    directory: string;
    success: boolean;
    filePath?: string;
    error?: string;
}

/**
 * Auto-export result
 */
export interface AutoExportResult {
    memoryHash: string;
    memoryIdHash: string;
    filename: string;
    exports: DirectoryExportResult[];
    totalSuccess: number;
    totalFailed: number;
}

/**
 * File system operations interface (injectable for platform support)
 */
export interface FileSystemOps {
    /** Create directory recursively */
    mkdir(path: string): Promise<void>;
    /** Write file contents */
    writeFile(path: string, content: string): Promise<void>;
    /** Check if directory exists */
    exists(path: string): Promise<boolean>;
    /** Join path segments */
    join(...segments: string[]): string;
}

/**
 * Profile lookup interface
 */
interface ProfileLookup {
    getDisplayName(personId: string): Promise<string | undefined>;
}

/**
 * Dependencies for MemoryAutoExportPlan
 */
export interface MemoryAutoExportDependencies {
    /** MemoryExportPlan for creating signed HTML */
    memoryExportPlan: MemoryExportPlan;

    /** File system operations */
    fs: FileSystemOps;

    /** Export directories (outside app data) */
    exportDirectories: string[];

    /** Get memory object by hash */
    getMemory: (hash: SHA256Hash) => Promise<Memory | undefined>;

    /** Get my person ID */
    getMyPersonId: () => Promise<SHA256IdHash<Person>>;

    /** Optional: Get display name for person */
    profileLookup?: ProfileLookup;

    /** Optional: Create AffirmationCertificate for memory */
    createMemoryCertificate?: (params: {
        memoryHash: string;
        memoryIdHash: string;
        memoryTitle: string;
        author: string;
    }) => Promise<{
        certificateHash: string;
        signature: string;
        signingKey: string;
    }>;
}

/**
 * MemoryAutoExportPlan - Automatic export to safe locations
 */
export class MemoryAutoExportPlan {
    constructor(private deps: MemoryAutoExportDependencies) {}

    /**
     * Sanitize title for use as filename.
     * Removes special characters, replaces spaces with hyphens.
     */
    private sanitizeFilename(title: string): string {
        return title
            .toLowerCase()
            .replace(/[^a-z0-9\s-]/g, '')
            .replace(/\s+/g, '-')
            .replace(/-+/g, '-')
            .substring(0, 80)
            .replace(/^-|-$/g, '');
    }

    /**
     * Generate filename from memory title.
     * Format: {sanitized-title}.html
     */
    generateFilename(title: string): string {
        const sanitized = this.sanitizeFilename(title);
        if (!sanitized) {
            // Fallback if title produces empty string
            return `memory-${Date.now()}.html`;
        }
        return `${sanitized}.html`;
    }

    /**
     * Create W3C Verifiable Credential for memory.
     */
    private async createVerifiableCredential(params: {
        memoryHash: string;
        memoryIdHash: string;
        memoryTitle: string;
        author: string;
        authorName?: string;
        certificateHash?: string;
        signature?: string;
        signingKey?: string;
    }): Promise<VerifiableCredential> {
        const now = new Date().toISOString();
        const issuerDID = `did:one:sha256:${params.author}`;
        const subjectDID = `did:one:sha256:${params.memoryIdHash}`;

        const vc: VerifiableCredential = {
            '@context': [
                'https://www.w3.org/2018/credentials/v1',
                'https://lama.one/credentials/memory/v1'
            ],
            type: ['VerifiableCredential', 'MemoryCredential'],
            issuer: issuerDID,
            issuanceDate: now,
            credentialSubject: {
                id: subjectDID,
                type: 'Memory',
                memoryHash: params.memoryHash,
                memoryTitle: params.memoryTitle,
                author: params.author,
                authorName: params.authorName
            }
        };

        // Add proof if certificate was created
        if (params.signature && params.signingKey) {
            vc.proof = {
                type: 'Ed25519Signature2020',
                created: now,
                proofPurpose: 'assertionMethod',
                verificationMethod: `${issuerDID}#keys-1`,
                proofValue: params.signature
            };
        }

        return vc;
    }

    /**
     * Inject metadata into exported HTML.
     * Adds a metadata section before </body> with all required fields.
     */
    private injectMetadata(html: string, metadata: ExportMetadata): string {
        const metadataHtml = this.buildMetadataSection(metadata);

        // Find </body> or end of document to insert metadata
        const bodyCloseIndex = html.lastIndexOf('</body>');
        if (bodyCloseIndex !== -1) {
            return html.slice(0, bodyCloseIndex) + metadataHtml + html.slice(bodyCloseIndex);
        }

        // Fallback: append at end
        return html + metadataHtml;
    }

    /**
     * Build HTML section with export metadata.
     */
    private buildMetadataSection(metadata: ExportMetadata): string {
        const authorDisplay = metadata.authorName || metadata.author.substring(0, 16) + '...';
        const exportDate = new Date(metadata.exportedAt).toISOString();
        const updateDate = new Date(metadata.lastUpdate).toISOString();

        let vcJson = '';
        if (metadata.verifiableCredential) {
            vcJson = JSON.stringify(metadata.verifiableCredential, null, 2);
        }

        return `
<!-- LAMA Memory Export Metadata -->
<footer class="lama-export-metadata" itemscope itemtype="https://lama.one/MemoryExport">
  <hr style="margin: 2rem 0; border: none; border-top: 1px solid #ccc;">
  <div style="font-family: system-ui, sans-serif; font-size: 0.875rem; color: #666;">
    <h4 style="margin: 0 0 1rem; color: #333;">Memory Export Information</h4>
    <dl style="display: grid; grid-template-columns: auto 1fr; gap: 0.5rem 1rem; margin: 0;">
      <dt style="font-weight: 600;">Author:</dt>
      <dd style="margin: 0;" itemprop="author">${this.escapeHtml(authorDisplay)}</dd>

      <dt style="font-weight: 600;">Last Update:</dt>
      <dd style="margin: 0;" itemprop="lastUpdate">
        <time datetime="${updateDate}">${updateDate}</time>
      </dd>

      <dt style="font-weight: 600;">Hash:</dt>
      <dd style="margin: 0; font-family: monospace; word-break: break-all;" itemprop="hash">${metadata.hash}</dd>

      <dt style="font-weight: 600;">ID Hash:</dt>
      <dd style="margin: 0; font-family: monospace; word-break: break-all;" itemprop="idHash">${metadata.idHash}</dd>

      <dt style="font-weight: 600;">Exported:</dt>
      <dd style="margin: 0;" itemprop="exportedAt">
        <time datetime="${exportDate}">${exportDate}</time>
      </dd>
    </dl>
    ${vcJson ? `
    <details style="margin-top: 1rem;">
      <summary style="cursor: pointer; font-weight: 600;">Verifiable Credential</summary>
      <pre style="background: #f5f5f5; padding: 1rem; border-radius: 4px; overflow-x: auto; font-size: 0.75rem;" itemprop="verifiableCredential">${this.escapeHtml(vcJson)}</pre>
    </details>
    ` : ''}
  </div>
</footer>
`;
    }

    /**
     * Escape HTML entities.
     */
    private escapeHtml(str: string): string {
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /**
     * Export memory to a single directory.
     */
    private async exportToDirectory(
        html: string,
        filename: string,
        directory: string
    ): Promise<DirectoryExportResult> {
        try {
            // Ensure directory exists
            await this.deps.fs.mkdir(directory);

            // Write file
            const filePath = this.deps.fs.join(directory, filename);
            await this.deps.fs.writeFile(filePath, html);

            console.log(`[MemoryAutoExport] Exported to: ${filePath}`);

            return {
                directory,
                success: true,
                filePath
            };
        } catch (error: any) {
            console.warn(`[MemoryAutoExport] Failed to export to ${directory}:`, error.message);
            return {
                directory,
                success: false,
                error: error.message
            };
        }
    }

    /**
     * Auto-export memory to all configured safe locations.
     *
     * @param memoryHash - Hash of the memory object
     * @param memoryIdHash - ID hash of the memory object
     * @param options - Export options (passed to MemoryExportPlan)
     */
    async autoExport(
        memoryHash: SHA256Hash,
        memoryIdHash: SHA256IdHash<any>,
        options?: ExportOptions
    ): Promise<AutoExportResult> {
        // Get memory object for title
        const memory = await this.deps.getMemory(memoryHash);
        if (!memory) {
            throw new Error(`Memory not found: ${memoryHash}`);
        }

        const myPersonId = await this.deps.getMyPersonId();

        // Get author display name
        const authorName = this.deps.profileLookup
            ? await this.deps.profileLookup.getDisplayName(memory.author)
            : undefined;

        // Generate base HTML using MemoryExportPlan
        const baseHtml = await this.deps.memoryExportPlan.exportMemory(memoryHash, {
            sign: true,
            embedProfile: true,
            embedCertificateChain: true,
            ...options
        });

        // Create certificate and VC if available
        let verifiableCredential: VerifiableCredential | undefined;
        if (this.deps.createMemoryCertificate) {
            try {
                const certResult = await this.deps.createMemoryCertificate({
                    memoryHash: String(memoryHash),
                    memoryIdHash: String(memoryIdHash),
                    memoryTitle: memory.title,
                    author: memory.author
                });

                verifiableCredential = await this.createVerifiableCredential({
                    memoryHash: String(memoryHash),
                    memoryIdHash: String(memoryIdHash),
                    memoryTitle: memory.title,
                    author: memory.author,
                    authorName,
                    certificateHash: certResult.certificateHash,
                    signature: certResult.signature,
                    signingKey: certResult.signingKey
                });
            } catch (error) {
                console.warn('[MemoryAutoExport] Could not create VC:', error);
                // Continue without VC - signature is still in base HTML
            }
        } else {
            // Create VC without certificate (no proof)
            verifiableCredential = await this.createVerifiableCredential({
                memoryHash: String(memoryHash),
                memoryIdHash: String(memoryIdHash),
                memoryTitle: memory.title,
                author: memory.author,
                authorName
            });
        }

        // Build metadata
        const now = Date.now();
        const metadata: ExportMetadata = {
            hash: String(memoryHash),
            idHash: String(memoryIdHash),
            author: memory.author,
            authorName,
            exportedAt: now,
            lastUpdate: now, // TODO: Get from version map if available
            verifiableCredential
        };

        // Inject metadata into HTML
        const finalHtml = this.injectMetadata(baseHtml, metadata);

        // Generate filename
        const filename = this.generateFilename(memory.title);

        // Export to all directories
        const exports: DirectoryExportResult[] = [];
        for (const directory of this.deps.exportDirectories) {
            const result = await this.exportToDirectory(finalHtml, filename, directory);
            exports.push(result);
        }

        const totalSuccess = exports.filter(e => e.success).length;
        const totalFailed = exports.filter(e => !e.success).length;

        if (totalSuccess === 0 && totalFailed > 0) {
            console.error('[MemoryAutoExport] All exports failed!', exports);
        }

        return {
            memoryHash: String(memoryHash),
            memoryIdHash: String(memoryIdHash),
            filename,
            exports,
            totalSuccess,
            totalFailed
        };
    }

    /**
     * Get default export directories for current platform.
     * These directories should survive "Delete all App Data" operations.
     */
    static getDefaultExportDirectories(homeDir: string, platform: string): string[] {
        const directories: string[] = [];

        // Primary: Documents folder (all platforms)
        if (platform === 'win32') {
            directories.push(`${homeDir}\\Documents\\LAMA\\memories`);
        } else {
            directories.push(`${homeDir}/Documents/LAMA/memories`);
        }

        // macOS: iCloud Documents (if available)
        if (platform === 'darwin') {
            directories.push(`${homeDir}/Library/Mobile Documents/com~apple~CloudDocs/LAMA/memories`);
        }

        return directories;
    }
}
