import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateEnvironmentConfig } from '../../util/envValidator.js';
import {
  isResendTestAddress,
  isResendRecipientRestrictionError,
  prepareEmailDispatch,
  classifyResendError,
  sendEmail
} from '../../util/email.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverDir = path.resolve(__dirname, '../../..');

const baseProdEnv = {
  NODE_ENV: 'production',
  PORT: '4000',
  JWT_SECRET: 'a_very_secure_production_jwt_secret_key_over_32_chars',
  DATABASE_URL: 'postgresql://postgres:pass@db.example.com:6543/postgres',
  STORAGE_PROVIDER: 's3',
  S3_BUCKET: 'prod-bucket',
  S3_ACCESS_KEY_ID: 'key_id',
  S3_SECRET_ACCESS_KEY: 'secret_key',
  CLIENT_URL: 'https://crm.myagency.com',
  RESEND_API_KEY: 're_test_dummy_key_123456',
  EMAIL_FROM_ADDRESS: 'propertee <noreply@myagency.com>'
};

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

async function run() {
  // 1. Standard production validation remains strict
  await test('production rejects missing EMAIL_FROM_ADDRESS when EMAIL_TEST_MODE is unset', () => {
    const res = validateEnvironmentConfig({ ...baseProdEnv, EMAIL_FROM_ADDRESS: '' });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('EMAIL_FROM_ADDRESS')));
  });

  await test('production rejects onboarding@resend.dev when EMAIL_TEST_MODE is unset', () => {
    const res = validateEnvironmentConfig({ ...baseProdEnv, EMAIL_FROM_ADDRESS: 'onboarding@resend.dev' });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('verified sender domain')));
  });

  await test('production rejects Display Name <onboarding@resend.dev> when EMAIL_TEST_MODE=false', () => {
    const res = validateEnvironmentConfig({
      ...baseProdEnv,
      EMAIL_TEST_MODE: 'false',
      EMAIL_FROM_ADDRESS: 'propertee <onboarding@resend.dev>'
    });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('verified sender domain')));
  });

  await test('production passes cleanly with verified domain and EMAIL_TEST_MODE unset/false', () => {
    const res = validateEnvironmentConfig({ ...baseProdEnv, EMAIL_TEST_MODE: 'false' });
    assert.equal(res.valid, true);
    assert.equal(res.errors.length, 0);
    assert.equal(res.warnings.length, 0);
  });

  // 2. Explicit temporary EMAIL_TEST_MODE=true behavior
  await test('production allows onboarding@resend.dev when EMAIL_TEST_MODE=true and RESEND_API_KEY is set, with explicit warning', () => {
    const res = validateEnvironmentConfig({
      ...baseProdEnv,
      EMAIL_TEST_MODE: 'true',
      EMAIL_FROM_ADDRESS: 'onboarding@resend.dev'
    });
    assert.equal(res.valid, true);
    assert.equal(res.errors.length, 0);
    assert.ok(res.warnings.some((w) => w.includes('EMAIL_TEST_MODE=true')));
  });

  await test('production allows Display Name <onboarding@resend.dev> when EMAIL_TEST_MODE=true', () => {
    const res = validateEnvironmentConfig({
      ...baseProdEnv,
      EMAIL_TEST_MODE: 'true',
      EMAIL_FROM_ADDRESS: 'propertee <onboarding@resend.dev>'
    });
    assert.equal(res.valid, true);
    assert.equal(res.errors.length, 0);
    assert.ok(res.warnings.length >= 1);
  });

  await test('EMAIL_TEST_MODE=true in production still requires RESEND_API_KEY and EMAIL_FROM_ADDRESS', () => {
    const noKey = validateEnvironmentConfig({
      ...baseProdEnv,
      EMAIL_TEST_MODE: 'true',
      RESEND_API_KEY: '',
      EMAIL_FROM_ADDRESS: 'onboarding@resend.dev'
    });
    assert.equal(noKey.valid, false);
    assert.ok(noKey.errors.some((e) => e.includes('RESEND_API_KEY')));

    const noFrom = validateEnvironmentConfig({
      ...baseProdEnv,
      EMAIL_TEST_MODE: 'true',
      EMAIL_FROM_ADDRESS: ''
    });
    assert.equal(noFrom.valid, false);
    assert.ok(noFrom.errors.some((e) => e.includes('EMAIL_FROM_ADDRESS')));
  });

  await test('EMAIL_TEST_MODE=true rejects non-onboarding resend.dev addresses', () => {
    const res = validateEnvironmentConfig({
      ...baseProdEnv,
      EMAIL_TEST_MODE: 'true',
      EMAIL_FROM_ADDRESS: 'random@resend.dev'
    });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('onboarding@resend.dev')));
  });

  await test('invalid EMAIL_TEST_MODE or invalid EMAIL_TEST_RECIPIENT is rejected', () => {
    const badFlag = validateEnvironmentConfig({ ...baseProdEnv, EMAIL_TEST_MODE: 'yes' });
    assert.equal(badFlag.valid, false);
    assert.ok(badFlag.errors.some((e) => e.includes('EMAIL_TEST_MODE')));

    const badRecip = validateEnvironmentConfig({
      ...baseProdEnv,
      EMAIL_TEST_MODE: 'true',
      EMAIL_FROM_ADDRESS: 'onboarding@resend.dev',
      EMAIL_TEST_RECIPIENT: 'not-an-email'
    });
    assert.equal(badRecip.valid, false);
    assert.ok(badRecip.errors.some((e) => e.includes('EMAIL_TEST_RECIPIENT')));
  });

  await test('warns if EMAIL_TEST_MODE=true is left enabled with a custom domain or if EMAIL_TEST_RECIPIENT is set while disabled', () => {
    const leftOn = validateEnvironmentConfig({
      ...baseProdEnv,
      EMAIL_TEST_MODE: 'true',
      EMAIL_FROM_ADDRESS: 'noreply@myagency.com'
    });
    assert.equal(leftOn.valid, true);
    assert.ok(leftOn.warnings.some((w) => w.includes('custom domain')));

    const ignoredRecip = validateEnvironmentConfig({
      ...baseProdEnv,
      EMAIL_TEST_MODE: 'false',
      EMAIL_TEST_RECIPIENT: 'owner@gmail.com'
    });
    assert.equal(ignoredRecip.valid, true);
    assert.ok(ignoredRecip.warnings.some((w) => w.includes('EMAIL_TEST_RECIPIENT')));
  });

  // 3. Boot enforcement subprocess checks (verifies real process exit behavior)
  await test('enforceEnvironmentValidation exits with code 1 in production with onboarding@resend.dev when EMAIL_TEST_MODE is unset', () => {
    const child = spawnSync(
      process.execPath,
      ['-e', "import('./src/util/envValidator.js').then(m => m.enforceEnvironmentValidation())"],
      {
        cwd: serverDir,
        env: { ...process.env, ...baseProdEnv, EMAIL_FROM_ADDRESS: 'onboarding@resend.dev', EMAIL_TEST_MODE: '' },
        encoding: 'utf8'
      }
    );
    assert.equal(child.status, 1);
    assert.ok(child.stderr.includes('EMAIL_FROM_ADDRESS'));
  });

  await test('enforceEnvironmentValidation boots with exit code 0 in production when EMAIL_TEST_MODE=true and prints warning banner', () => {
    const child = spawnSync(
      process.execPath,
      ['-e', "import('./src/util/envValidator.js').then(m => m.enforceEnvironmentValidation())"],
      {
        cwd: serverDir,
        env: { ...process.env, ...baseProdEnv, EMAIL_FROM_ADDRESS: 'onboarding@resend.dev', EMAIL_TEST_MODE: 'true' },
        encoding: 'utf8'
      }
    );
    assert.equal(child.status, 0);
    assert.ok(child.stderr.includes('TEMPORARY EMAIL TEST MODE ACTIVE'));
  });

  await test('config.js loads cleanly in production with EMAIL_TEST_MODE=true and onboarding@resend.dev', () => {
    const child = spawnSync(
      process.execPath,
      [
        '-e',
        "import('./src/config.js').then(({ default: cfg }) => { if (!cfg.emailTestMode || cfg.emailFrom !== 'onboarding@resend.dev' || cfg.emailTestRecipient !== 'owner@gmail.com') process.exit(2); })"
      ],
      {
        cwd: serverDir,
        env: {
          ...process.env,
          ...baseProdEnv,
          EMAIL_FROM_ADDRESS: 'onboarding@resend.dev',
          EMAIL_TEST_MODE: 'true',
          EMAIL_TEST_RECIPIENT: 'owner@gmail.com'
        },
        encoding: 'utf8'
      }
    );
    assert.equal(child.status, 0, `Expected config.js subprocess to exit 0, stderr: ${child.stderr}`);
  });

  // 4. Email recipient & Resend sandbox restriction handling
  await test('isResendTestAddress and isResendRecipientRestrictionError identify Resend sandbox rules', () => {
    assert.equal(isResendTestAddress('onboarding@resend.dev'), true);
    assert.equal(isResendTestAddress('propertee <delivered@resend.dev>'), true);
    assert.equal(isResendTestAddress('client@gmail.com'), false);

    assert.equal(
      isResendRecipientRestrictionError('You can only send testing emails to your own email address (owner@gmail.com).'),
      true
    );
    assert.equal(
      isResendRecipientRestrictionError('Please verify a domain at resend.com/domains to send to external recipients.'),
      true
    );
    assert.equal(isResendRecipientRestrictionError('Network timeout'), false);
  });

  await test('prepareEmailDispatch redirects external recipients when EMAIL_TEST_MODE=true and EMAIL_TEST_RECIPIENT is set, preserving *@resend.dev', () => {
    const res = prepareEmailDispatch({
      to: ['buyer@example.com', 'delivered@resend.dev'],
      subject: 'Your Magic Link',
      emailTestMode: true,
      emailTestRecipient: 'owner@gmail.com'
    });
    assert.deepEqual(res.effectiveRecipients, ['owner@gmail.com', 'delivered@resend.dev']);
    assert.deepEqual(res.redirectedFrom, ['buyer@example.com']);
    assert.equal(res.effectiveSubject, '[TEST MODE - To: buyer@example.com] Your Magic Link');
  });

  await test('prepareEmailDispatch does NOT redirect when EMAIL_TEST_MODE=false even if EMAIL_TEST_RECIPIENT is set', () => {
    const res = prepareEmailDispatch({
      to: 'buyer@example.com',
      subject: 'Your Magic Link',
      emailTestMode: false,
      emailTestRecipient: 'owner@gmail.com'
    });
    assert.deepEqual(res.effectiveRecipients, ['buyer@example.com']);
    assert.deepEqual(res.redirectedFrom, []);
    assert.equal(res.effectiveSubject, 'Your Magic Link');
  });

  await test('classifyResendError surfaces Resend sandbox recipient restrictions instead of falling back to mock', () => {
    const classified = classifyResendError(
      'You can only send testing emails to your own email address (owner@gmail.com).',
      { emailTestMode: true, fromAddress: 'onboarding@resend.dev', recipients: ['client@example.com'] }
    );
    assert.equal(classified.testModeRestricted, true);
    assert.equal(classified.result.ok, false);
    assert.equal(classified.result.provider, 'resend');
    assert.equal(classified.result.testModeRestricted, true);
  });

  await test('sendEmail works cleanly in isolated mock fallback when no SMTP or Resend key is configured', () => {
    const child = spawnSync(
      process.execPath,
      [
        '-e',
        "import('./src/util/email.js').then(async ({ sendEmail }) => { const res = await sendEmail({ to: 'delivered@resend.dev', subject: 'Unit test mock email', html: '<p>Hello</p>', text: 'Hello' }); if (!res.ok || res.provider !== 'mock' || !res.mocked) process.exit(2); })"
      ],
      {
        cwd: serverDir,
        env: {
          ...process.env,
          NODE_ENV: 'test',
          JWT_SECRET: 'test_secret_key_for_email_unit_test_over_32',
          PGHOST: 'localhost',
          SMTP_HOST: '',
          SMTP_USER: '',
          SMTP_PASS: '',
          RESEND_API_KEY: ''
        },
        encoding: 'utf8'
      }
    );
    assert.equal(child.status, 0, `Expected mock sendEmail child to exit 0, stderr: ${child.stderr}`);
  });

  console.log(`\nAll ${passed} email configuration & validation tests passed.`);
}

run().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
