/**
 * SkillLoader - Load knowledge work plugin skills
 *
 * Loads skill content from the knowledge-work-plugins repository.
 * Skills are markdown files with domain expertise that get injected
 * into AI system prompts.
 *
 * Plugin structure:
 *   plugin-name/
 *   ├── .claude-plugin/plugin.json  (manifest with name, description)
 *   └── skills/
 *       └── skill-name/
 *           └── SKILL.md  (skill content)
 */

import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';

const MessageBus = createMessageBus('SkillLoader');

export interface PluginInfo {
  id: string;
  name: string;
  description: string;
  skillCount: number;
}

export interface SkillContent {
  pluginId: string;
  skillId: string;
  name: string;
  description: string;
  content: string;
}

export interface SkillLoaderDeps {
  /** Read file contents */
  readFile: (path: string) => Promise<string>;
  /** Check if path exists */
  exists: (path: string) => Promise<boolean>;
  /** List directory contents */
  readDir: (path: string) => Promise<string[]>;
  /** Base path to knowledge-work-plugins */
  pluginsPath: string;
}

// Cache for loaded skills
const skillCache = new Map<string, SkillContent[]>();
const pluginCache = new Map<string, PluginInfo>();

/**
 * List available plugins
 */
export async function listPlugins(deps: SkillLoaderDeps): Promise<PluginInfo[]> {
  const plugins: PluginInfo[] = [];

  try {
    const entries = await deps.readDir(deps.pluginsPath);

    for (const entry of entries) {
      // Skip non-plugin directories
      if (entry.startsWith('.') || entry === 'LICENSE' || entry === 'README.md') {
        continue;
      }

      const pluginPath = `${deps.pluginsPath}/${entry}`;
      const manifestPath = `${pluginPath}/.claude-plugin/plugin.json`;

      if (await deps.exists(manifestPath)) {
        try {
          const manifestJson = await deps.readFile(manifestPath);
          const manifest = JSON.parse(manifestJson);

          // Count skills
          const skillsPath = `${pluginPath}/skills`;
          let skillCount = 0;
          if (await deps.exists(skillsPath)) {
            const skillDirs = await deps.readDir(skillsPath);
            skillCount = skillDirs.filter(d => !d.startsWith('.')).length;
          }

          const info: PluginInfo = {
            id: entry,
            name: manifest.name || entry,
            description: manifest.description || '',
            skillCount,
          };

          plugins.push(info);
          pluginCache.set(entry, info);
        } catch (e) {
          MessageBus.send('warn', `Failed to load plugin manifest: ${entry}`, e);
        }
      }
    }
  } catch (e) {
    MessageBus.send('error', 'Failed to list plugins:', e);
  }

  return plugins;
}

/**
 * Load all skills from a plugin
 */
export async function loadPluginSkills(
  deps: SkillLoaderDeps,
  pluginId: string
): Promise<SkillContent[]> {
  // Check cache
  if (skillCache.has(pluginId)) {
    return skillCache.get(pluginId)!;
  }

  const skills: SkillContent[] = [];
  const skillsPath = `${deps.pluginsPath}/${pluginId}/skills`;

  try {
    if (!(await deps.exists(skillsPath))) {
      MessageBus.send('warn', `No skills directory for plugin: ${pluginId}`);
      return skills;
    }

    const skillDirs = await deps.readDir(skillsPath);

    for (const skillDir of skillDirs) {
      if (skillDir.startsWith('.')) continue;

      const skillMdPath = `${skillsPath}/${skillDir}/SKILL.md`;

      if (await deps.exists(skillMdPath)) {
        try {
          const content = await deps.readFile(skillMdPath);

          // Parse YAML frontmatter
          const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
          let name = skillDir;
          let description = '';
          let body = content;

          if (frontmatterMatch) {
            const frontmatter = frontmatterMatch[1];
            body = frontmatterMatch[2];

            // Simple YAML parsing for name and description
            const nameMatch = frontmatter.match(/^name:\s*(.+)$/m);
            const descMatch = frontmatter.match(/^description:\s*(.+)$/m);

            if (nameMatch) name = nameMatch[1].trim();
            if (descMatch) description = descMatch[1].trim();
          }

          skills.push({
            pluginId,
            skillId: skillDir,
            name,
            description,
            content: body.trim(),
          });
        } catch (e) {
          MessageBus.send('warn', `Failed to load skill: ${pluginId}/${skillDir}`, e);
        }
      }
    }

    // Cache results
    skillCache.set(pluginId, skills);
    MessageBus.send('debug', `Loaded ${skills.length} skills from plugin: ${pluginId}`);
  } catch (e) {
    MessageBus.send('error', `Failed to load skills for plugin: ${pluginId}`, e);
  }

  return skills;
}

/**
 * Load skills for multiple plugins and combine into prompt content
 */
export async function loadSkillsForPrompt(
  deps: SkillLoaderDeps,
  pluginIds: string[]
): Promise<string> {
  if (!pluginIds.length) return '';

  const sections: string[] = [];

  for (const pluginId of pluginIds) {
    const skills = await loadPluginSkills(deps, pluginId);

    if (skills.length > 0) {
      // Get plugin info for header
      let pluginName = pluginId;
      if (pluginCache.has(pluginId)) {
        pluginName = pluginCache.get(pluginId)!.name;
      }

      // Combine all skills from this plugin
      const skillContent = skills
        .map(s => `### ${s.name}\n\n${s.content}`)
        .join('\n\n---\n\n');

      sections.push(`## ${pluginName} Skills\n\n${skillContent}`);
    }
  }

  if (sections.length === 0) return '';

  return `# Domain Expertise\n\n${sections.join('\n\n---\n\n')}`;
}

/**
 * Clear skill cache (useful for development/hot reload)
 */
export function clearSkillCache(): void {
  skillCache.clear();
  pluginCache.clear();
}
