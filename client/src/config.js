export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
export const WS_URL  = import.meta.env.VITE_WS_URL  || 'ws://localhost:8000';
export const UPLOADS_URL = API_URL.replace(/\/api$/, '') + '/uploads';

export const FRAME_INTERVAL_MS = 500;
export const JPEG_QUALITY      = 0.7;
export const FRAME_WIDTH       = 640;
export const FRAME_HEIGHT      = 480;
export const DEBOUNCE_COUNT    = 3;

export const ADMIN_TOKEN_KEY = 'sci_admin_token';
