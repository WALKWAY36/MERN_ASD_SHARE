import 'dotenv/config'

const CONFIG = {
  IS_PROD: false,
  VERSION: '241028 v1.0.0',

  PORT: process.env.SERVER_PORT || 80,
  FILE_PATH: process.env.FILE_PATH,
  STATIC_PATH: process.env.STATIC_PATH,
  DB_PATH: process.env.DB_PATH,
  HTTPS_ENABLED: process.env.HTTPS_ENABLED === '1' || process.env.HTTPS_ENABLED === 'true',
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET,
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
  SMPT_HOST: process.env.SMTP_HOST,
  SMTP_PORT: process.env.SMTP_PORT,
  SMTP_USER: process.env.SMTP_USER,
  SMTP_PASSWORD: process.env.SMTP_PASSWORD,
  DATASET_DIR: process.env.DATASET_DIR,
  SUPERUSER_LOGIN: process.env.SUPERUSER_LOGIN,
  SUPREUSER_PASS: process.env.SUPREUSER_PASS,
  STREAM_TOKEN_SECRET: process.env.STREAM_TOKEN_SECRET,
  ML_SERVICE_TOKEN: process.env.ML_SERVICE_TOKEN,
  CORS_ALLOWED_ORIGINS: process.env.CORS_ALLOWED_ORIGINS
}

export { CONFIG }
