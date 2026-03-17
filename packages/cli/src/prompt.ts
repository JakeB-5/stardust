/**
 * @stardust/cli - Interactive Prompts
 *
 * Provides terminal prompts for text, password, confirm, select,
 * multiselect, and number inputs using Node.js readline.
 */

import * as readline from 'node:readline';
import { bold, cyan, green, yellow, dim, red, stripColors } from './colors.js';
import type { TextPromptOptions, NumberPromptOptions, Choice } from './types.js';

// ---------------------------------------------------------------------------
// Internal readline helpers
// ---------------------------------------------------------------------------

/** Create a readline interface bound to the terminal */
function createRL(): readline.Interface {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });
}

/** Ask a raw question via readline and resolve with the answer */
function askRaw(rl: readline.Interface, question: string): Promise<string> {
  return new Promise(resolve => {
    rl.question(question, answer => {
      resolve(answer);
    });
  });
}

/** Hide terminal echo for password input */
function hideInput(rl: readline.Interface): void {
  // Monkey-patch _writeToOutput to suppress echoed characters
  (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
    // Allow newlines (Enter key)
    if (s === '\r\n' || s === '\n' || s === '\r') {
      process.stdout.write('\n');
    }
    // Suppress all other characters
  };
}

/** Restore normal terminal echo */
function showInput(rl: readline.Interface): void {
  (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
    process.stdout.write(s);
  };
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

type ValidationResult = string | boolean | undefined;

function runValidation(
  validate: ((value: string) => ValidationResult) | undefined,
  value: string,
): string | null {
  if (!validate) return null;
  const result = validate(value);
  if (result === true || result === undefined) return null;
  if (result === false) return 'Invalid input';
  return result;
}

// ---------------------------------------------------------------------------
// Symbol helpers for select prompts
// ---------------------------------------------------------------------------

const POINTER = '❯';
const CHECK = '◉';
const UNCHECK = '◯';

// ---------------------------------------------------------------------------
// Raw mode key reading
// ---------------------------------------------------------------------------

type KeyHandler = (key: string, raw: Buffer) => void;

function readKey(handler: KeyHandler): () => void {
  const stdin = process.stdin;
  const wasRaw = stdin.isRaw ?? false;

  if (stdin.isTTY) {
    stdin.setRawMode(true);
  }
  stdin.resume();
  stdin.setEncoding('utf8');

  function onData(data: string | Buffer): void {
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data as string);
    const str = raw.toString('utf8');
    handler(str, raw);
  }

  stdin.on('data', onData);

  return () => {
    stdin.removeListener('data', onData);
    if (stdin.isTTY) {
      stdin.setRawMode(wasRaw);
    }
    stdin.pause();
  };
}

// ---------------------------------------------------------------------------
// Text prompt
// ---------------------------------------------------------------------------

/**
 * Prompt for free-form text input.
 *
 * @example
 *   const name = await prompt.text('What is your name?', { default: 'World' })
 */
async function text(message: string, options: TextPromptOptions = {}): Promise<string> {
  const rl = createRL();

  const defaultStr = options.default !== undefined
    ? dim(` (${options.default})`)
    : '';

  const label = `${bold(cyan('?'))} ${bold(message)}${defaultStr} `;

  while (true) {
    const answer = await askRaw(rl, label);
    const value = answer.trim() || options.default || '';

    if (options.required && !value) {
      process.stdout.write(red('  This field is required.\n'));
      continue;
    }

    const error = runValidation(options.validate, value);
    if (error) {
      process.stdout.write(red(`  ${error}\n`));
      continue;
    }

    rl.close();
    return value;
  }
}

// ---------------------------------------------------------------------------
// Password prompt
// ---------------------------------------------------------------------------

/**
 * Prompt for a password (hidden input).
 *
 * @example
 *   const pass = await prompt.password('Enter password:')
 */
async function password(message: string): Promise<string> {
  const rl = createRL();
  hideInput(rl);

  const label = `${bold(cyan('?'))} ${bold(message)} `;

  process.stdout.write(label);

  const value = await new Promise<string>(resolve => {
    let buf = '';

    function onData(data: string): void {
      for (const ch of data) {
        if (ch === '\r' || ch === '\n') {
          process.stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(buf);
          return;
        }
        if (ch === '\u0003') {
          // Ctrl+C
          process.stdout.write('\n');
          process.exit(1);
        }
        if (ch === '\u007f' || ch === '\b') {
          // Backspace
          buf = buf.slice(0, -1);
        } else {
          buf += ch;
        }
      }
    }

    process.stdin.setEncoding('utf8');
    if (process.stdin.isTTY) process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', onData);
  });

  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  rl.close();
  return value;
}

// ---------------------------------------------------------------------------
// Confirm prompt
// ---------------------------------------------------------------------------

/**
 * Prompt for a yes/no confirmation.
 *
 * @example
 *   const ok = await prompt.confirm('Are you sure?', true)
 */
async function confirm(message: string, defaultValue = false): Promise<boolean> {
  const rl = createRL();
  const hint = defaultValue ? dim(' (Y/n)') : dim(' (y/N)');
  const label = `${bold(cyan('?'))} ${bold(message)}${hint} `;

  while (true) {
    const answer = await askRaw(rl, label);
    const trimmed = answer.trim().toLowerCase();

    if (!trimmed) {
      rl.close();
      return defaultValue;
    }

    if (trimmed === 'y' || trimmed === 'yes') {
      rl.close();
      return true;
    }
    if (trimmed === 'n' || trimmed === 'no') {
      rl.close();
      return false;
    }

    process.stdout.write(red('  Please answer y or n.\n'));
  }
}

// ---------------------------------------------------------------------------
// Select prompt
// ---------------------------------------------------------------------------

/**
 * Prompt for a single selection from a list of choices.
 * Uses arrow keys to navigate (falls back to numbered list if not a TTY).
 *
 * @example
 *   const color = await prompt.select('Pick a color', [
 *     { label: 'Red', value: 'red' },
 *     { label: 'Blue', value: 'blue' },
 *   ])
 */
async function select(message: string, choices: Choice[]): Promise<string> {
  const active = choices.filter(c => !c.disabled);

  if (active.length === 0) {
    throw new Error('select: no choices provided');
  }

  // Fallback for non-TTY
  if (!process.stdin.isTTY) {
    return selectFallback(message, active);
  }

  return new Promise((resolve, reject) => {
    let selected = 0;
    const rows = active.length;

    function render(): void {
      // Move cursor up to redraw
      if (selected > 0) {
        process.stdout.write(`\x1b[${selected}A`);
      }
      process.stdout.write('\r\x1b[K');
      process.stdout.write(`${bold(cyan('?'))} ${bold(message)}\n`);

      for (let i = 0; i < active.length; i++) {
        const choice = active[i]!;
        const isSelected = i === selected;
        const pointer = isSelected ? cyan(POINTER) : ' ';
        const label = isSelected ? bold(choice.label) : choice.label;
        const hint = choice.hint ? dim(` — ${choice.hint}`) : '';
        process.stdout.write(`\r\x1b[K ${pointer} ${label}${hint}\n`);
      }
    }

    // Initial render
    render();

    const stopReading = readKey((key) => {
      if (key === '\u0003') {
        // Ctrl+C
        stopReading();
        process.stdout.write('\n');
        process.exit(1);
      }

      if (key === '\r' || key === '\n') {
        stopReading();
        // Move cursor up past all choices + question line and clear
        process.stdout.write(`\x1b[${rows + 1}A\r\x1b[J`);
        const chosen = active[selected]!;
        process.stdout.write(
          `${bold(cyan('?'))} ${bold(message)} ${green(chosen.label)}\n`,
        );
        resolve(chosen.value);
        return;
      }

      // Up arrow
      if (key === '\x1b[A') {
        selected = (selected - 1 + rows) % rows;
        // Move cursor up to start of choices
        process.stdout.write(`\x1b[${rows}A`);
        render();
        return;
      }

      // Down arrow
      if (key === '\x1b[B') {
        selected = (selected + 1) % rows;
        process.stdout.write(`\x1b[${rows}A`);
        render();
        return;
      }
    });
  });
}

async function selectFallback(message: string, choices: Choice[]): Promise<string> {
  const rl = createRL();
  process.stdout.write(`${bold(cyan('?'))} ${bold(message)}\n`);
  choices.forEach((c, i) => {
    process.stdout.write(`  ${dim(`${i + 1}.`)} ${c.label}\n`);
  });

  while (true) {
    const answer = await askRaw(rl, `Enter number (1-${choices.length}): `);
    const num = parseInt(answer.trim(), 10);
    if (!isNaN(num) && num >= 1 && num <= choices.length) {
      rl.close();
      return choices[num - 1]!.value;
    }
    process.stdout.write(red(`  Please enter a number between 1 and ${choices.length}.\n`));
  }
}

// ---------------------------------------------------------------------------
// Multiselect prompt
// ---------------------------------------------------------------------------

/**
 * Prompt for multiple selections from a list of choices.
 * Uses arrow keys to navigate, space to toggle, enter to confirm.
 *
 * @example
 *   const features = await prompt.multiselect('Select features', [
 *     { label: 'TypeScript', value: 'ts' },
 *     { label: 'ESLint', value: 'eslint' },
 *   ])
 */
async function multiselect(message: string, choices: Choice[]): Promise<string[]> {
  const active = choices.filter(c => !c.disabled);

  if (active.length === 0) {
    throw new Error('multiselect: no choices provided');
  }

  // Fallback for non-TTY
  if (!process.stdin.isTTY) {
    return multiselectFallback(message, active);
  }

  return new Promise((resolve, reject) => {
    let cursor = 0;
    const checked = new Set<number>();
    const rows = active.length;

    function render(): void {
      process.stdout.write('\r\x1b[K');
      process.stdout.write(
        `${bold(cyan('?'))} ${bold(message)} ${dim('(space to toggle, enter to confirm)')}\n`,
      );
      for (let i = 0; i < active.length; i++) {
        const choice = active[i]!;
        const isCursor = i === cursor;
        const isChecked = checked.has(i);
        const pointer = isCursor ? cyan(POINTER) : ' ';
        const checkIcon = isChecked ? cyan(CHECK) : dim(UNCHECK);
        const label = isCursor ? bold(choice.label) : choice.label;
        const hint = choice.hint ? dim(` — ${choice.hint}`) : '';
        process.stdout.write(`\r\x1b[K ${pointer} ${checkIcon} ${label}${hint}\n`);
      }
    }

    // Initial render
    render();

    const stopReading = readKey((key) => {
      if (key === '\u0003') {
        stopReading();
        process.stdout.write('\n');
        process.exit(1);
      }

      if (key === '\r' || key === '\n') {
        stopReading();
        process.stdout.write(`\x1b[${rows + 1}A\r\x1b[J`);
        const values = Array.from(checked)
          .sort((a, b) => a - b)
          .map(i => active[i]!.value);
        const labels = Array.from(checked)
          .sort((a, b) => a - b)
          .map(i => active[i]!.label)
          .join(', ');
        process.stdout.write(
          `${bold(cyan('?'))} ${bold(message)} ${green(labels || '(none)')}\n`,
        );
        resolve(values);
        return;
      }

      // Space – toggle current
      if (key === ' ') {
        if (checked.has(cursor)) {
          checked.delete(cursor);
        } else {
          checked.add(cursor);
        }
        process.stdout.write(`\x1b[${rows}A`);
        render();
        return;
      }

      // Up arrow
      if (key === '\x1b[A') {
        cursor = (cursor - 1 + rows) % rows;
        process.stdout.write(`\x1b[${rows}A`);
        render();
        return;
      }

      // Down arrow
      if (key === '\x1b[B') {
        cursor = (cursor + 1) % rows;
        process.stdout.write(`\x1b[${rows}A`);
        render();
        return;
      }

      // 'a' – toggle all
      if (key === 'a' || key === 'A') {
        if (checked.size === active.length) {
          checked.clear();
        } else {
          for (let i = 0; i < active.length; i++) checked.add(i);
        }
        process.stdout.write(`\x1b[${rows}A`);
        render();
        return;
      }
    });
  });
}

async function multiselectFallback(message: string, choices: Choice[]): Promise<string[]> {
  const rl = createRL();
  process.stdout.write(`${bold(cyan('?'))} ${bold(message)}\n`);
  choices.forEach((c, i) => {
    process.stdout.write(`  ${dim(`${i + 1}.`)} ${c.label}\n`);
  });

  const answer = await askRaw(rl, `Enter numbers separated by comma (e.g. 1,3): `);
  rl.close();

  const nums = answer.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));
  return nums
    .filter(n => n >= 1 && n <= choices.length)
    .map(n => choices[n - 1]!.value);
}

// ---------------------------------------------------------------------------
// Number prompt
// ---------------------------------------------------------------------------

/**
 * Prompt for a numeric input.
 *
 * @example
 *   const count = await prompt.number('How many items?', { min: 1, max: 100 })
 */
async function number(message: string, options: NumberPromptOptions = {}): Promise<number> {
  const rl = createRL();

  const defaultStr = options.default !== undefined ? dim(` (${options.default})`) : '';
  const rangeHint =
    options.min !== undefined && options.max !== undefined
      ? dim(` [${options.min}-${options.max}]`)
      : options.min !== undefined
        ? dim(` [min: ${options.min}]`)
        : options.max !== undefined
          ? dim(` [max: ${options.max}]`)
          : '';

  const label = `${bold(cyan('?'))} ${bold(message)}${rangeHint}${defaultStr} `;

  while (true) {
    const answer = await askRaw(rl, label);
    const trimmed = answer.trim();

    if (!trimmed && options.default !== undefined) {
      rl.close();
      return options.default;
    }

    if (!trimmed && options.required) {
      process.stdout.write(red('  This field is required.\n'));
      continue;
    }

    const num = Number(trimmed);
    if (isNaN(num)) {
      process.stdout.write(red('  Please enter a valid number.\n'));
      continue;
    }

    if (options.min !== undefined && num < options.min) {
      process.stdout.write(red(`  Value must be at least ${options.min}.\n`));
      continue;
    }

    if (options.max !== undefined && num > options.max) {
      process.stdout.write(red(`  Value must be at most ${options.max}.\n`));
      continue;
    }

    if (options.validate) {
      const error = options.validate(num);
      if (error === false) {
        process.stdout.write(red('  Invalid input.\n'));
        continue;
      }
      if (typeof error === 'string') {
        process.stdout.write(red(`  ${error}\n`));
        continue;
      }
    }

    rl.close();
    return num;
  }
}

// ---------------------------------------------------------------------------
// Public prompt namespace
// ---------------------------------------------------------------------------

export const prompt = {
  text,
  password,
  confirm,
  select,
  multiselect,
  number,
};
