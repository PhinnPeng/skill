#!/usr/bin/env node
// Validate every skill's SKILL.md frontmatter and manual-invocation metadata sync.
// Zero dependencies. Requires Node.js >= 18.

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS_DIR = path.join(REPO_ROOT, 'skills');
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function parseScalar(raw) {
  const value = raw.trim();
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null' || value === '~') return null;
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      throw new Error(`Invalid double-quoted scalar: ${value}`);
    }
  }
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  if (value === '|' || value === '>' || value === '|-' || value === '>-' || value === '|+' || value === '>+') {
    throw new Error('Block scalars (| or >) are not supported by this minimal checker');
  }
  return value;
}

function parseYamlMap(lines, label) {
  const result = {};
  let currentParent = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === '' || /^\s*#/.test(line)) {
      continue;
    }
    const indentMatch = line.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1].length : 0;
    if (indent === 0) {
      const match = line.match(/^([A-Za-z0-9_-]+):(?:\s+(.*))?$/);
      if (!match) {
        throw new Error(`${label}:${index + 1}: cannot parse line: ${line}`);
      }
      const [, key, raw = ''] = match;
      if (Object.prototype.hasOwnProperty.call(result, key)) {
        throw new Error(`${label}:${index + 1}: duplicate key "${key}"`);
      }
      if (raw.trim() === '') {
        result[key] = {};
        currentParent = key;
      } else {
        result[key] = parseScalar(raw);
        currentParent = null;
      }
    } else {
      if (!currentParent) {
        throw new Error(`${label}:${index + 1}: indented line without a parent key`);
      }
      const match = line.match(/^\s+([A-Za-z0-9_-]+):(?:\s+(.*))?$/);
      if (!match) {
        throw new Error(`${label}:${index + 1}: cannot parse nested line: ${line}`);
      }
      const [, key, raw = ''] = match;
      const parent = result[currentParent];
      if (parent === null || typeof parent !== 'object' || Array.isArray(parent)) {
        throw new Error(`${label}:${index + 1}: parent "${currentParent}" is not a map`);
      }
      if (Object.prototype.hasOwnProperty.call(parent, key)) {
        throw new Error(`${label}:${index + 1}: duplicate key "${currentParent}.${key}"`);
      }
      if (raw.trim() === '') {
        throw new Error(`${label}:${index + 1}: nested maps deeper than one level are not supported`);
      }
      parent[key] = parseScalar(raw);
    }
  }
  return result;
}

function parseSkillFrontmatter(text, label) {
  const cleaned = text.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/);
  if (lines[0].trim() !== '---') {
    throw new Error(`${label}: missing opening YAML frontmatter delimiter (---)`);
  }
  let closing = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index].trim() === '---') {
      closing = index;
      break;
    }
  }
  if (closing === -1) {
    throw new Error(`${label}: missing closing YAML frontmatter delimiter (---)`);
  }
  return parseYamlMap(lines.slice(1, closing), label);
}

function validateSkill(skillDirName, skillDirPath, errors) {
  const skillFile = path.join(skillDirPath, 'SKILL.md');
  const relSkill = path.relative(REPO_ROOT, skillFile).replace(/\\/g, '/');
  let text;
  try {
    text = fs.readFileSync(skillFile, 'utf8');
  } catch (error) {
    errors.push(`${relSkill}: cannot read file: ${error.message}`);
    return;
  }

  let frontmatter;
  try {
    frontmatter = parseSkillFrontmatter(text, relSkill);
  } catch (error) {
    errors.push(error.message);
    return;
  }

  if (typeof frontmatter.name !== 'string' || frontmatter.name.trim() === '') {
    errors.push(`${relSkill}: frontmatter.name must be a non-empty string`);
  } else {
    if (frontmatter.name.length > 64 || !NAME_RE.test(frontmatter.name)) {
      errors.push(`${relSkill}: frontmatter.name must be kebab-case, max 64 characters`);
    }
    if (frontmatter.name !== skillDirName) {
      errors.push(`${relSkill}: frontmatter.name "${frontmatter.name}" must match directory "${skillDirName}"`);
    }
  }

  if (typeof frontmatter.description !== 'string' || frontmatter.description.trim() === '') {
    errors.push(`${relSkill}: frontmatter.description must be a non-empty string`);
  } else if (frontmatter.description.length > 1024) {
    errors.push(`${relSkill}: frontmatter.description exceeds 1024 characters`);
  }

  if (frontmatter['disable-model-invocation'] !== true) {
    errors.push(`${relSkill}: disable-model-invocation must be true (all skills in this repo are manual-only)`);
  }

  const openaiPath = path.join(skillDirPath, 'agents', 'openai.yaml');
  const relOpenai = path.relative(REPO_ROOT, openaiPath).replace(/\\/g, '/');
  if (!fs.existsSync(openaiPath)) {
    errors.push(`${relOpenai}: missing agents/openai.yaml required for Codex manual invocation sync`);
    return;
  }
  let openai;
  try {
    const yamlText = fs.readFileSync(openaiPath, 'utf8').replace(/^\uFEFF/, '');
    openai = parseYamlMap(yamlText.split(/\r?\n/), relOpenai);
  } catch (error) {
    errors.push(error.message);
    return;
  }

  if (!openai.policy || typeof openai.policy !== 'object' || Array.isArray(openai.policy)) {
    errors.push(`${relOpenai}: missing policy map`);
  } else if (openai.policy.allow_implicit_invocation !== false) {
    errors.push(`${relOpenai}: policy.allow_implicit_invocation must be false to match disable-model-invocation: true`);
  }
  if (!openai.interface || typeof openai.interface !== 'object' || Array.isArray(openai.interface)) {
    errors.push(`${relOpenai}: missing interface map`);
  } else {
    if (typeof openai.interface.display_name !== 'string' || openai.interface.display_name.trim() === '') {
      errors.push(`${relOpenai}: interface.display_name must be a non-empty string`);
    }
    if (
      typeof openai.interface.short_description !== 'string' ||
      openai.interface.short_description.trim() === ''
    ) {
      errors.push(`${relOpenai}: interface.short_description must be a non-empty string`);
    }
  }
}

function main() {
  const errors = [];
  if (!fs.existsSync(SKILLS_DIR)) {
    console.error(`[check-skills] skills directory not found: ${SKILLS_DIR}`);
    process.exitCode = 1;
    return;
  }
  const entries = fs
    .readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  let checked = 0;
  for (const skillDirName of entries) {
    const skillDirPath = path.join(SKILLS_DIR, skillDirName);
    if (!fs.existsSync(path.join(skillDirPath, 'SKILL.md'))) {
      errors.push(`skills/${skillDirName}: directory has no SKILL.md`);
      continue;
    }
    validateSkill(skillDirName, skillDirPath, errors);
    checked += 1;
  }
  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`[check-skills] ${error}`);
    }
    console.error(`[check-skills] FAILED: ${errors.length} error(s) across ${checked} skill(s).`);
    process.exitCode = 1;
    return;
  }
  console.log(`[check-skills] OK: ${checked} skill(s) validated; manual-invocation metadata is in sync.`);
}

main();
