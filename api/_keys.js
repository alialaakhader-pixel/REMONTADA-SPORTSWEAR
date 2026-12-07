import { createHash } from 'node:crypto';

// مفاتيح قراءة/تحديث برنامج الإشعارات — بنخزن الهاش بس، المفتاح نفسه مش في الريبو.
export const APP_KEY_HASHES = [
  '603cf0bd17eb58740b2898db8d3c772e74605e28f843a5992ab38c3423344ac7',
];

export function keyOk(given) {
  return !!given && APP_KEY_HASHES.includes(createHash('sha256').update(given).digest('hex'));
}

export function cors(res) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  res.setHeader('access-control-allow-headers', 'authorization, content-type, accept');
  res.setHeader('access-control-max-age', '600');
}
