'use strict';

const os = require('node:os');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '[::1]']);
const VIRTUAL = /vethernet|virtual|vmware|wsl|docker|loopback|vpn|tailscale|zerotier|hamachi/i;

function lanIp(interfaces = os.networkInterfaces()) {
  const found = [];
  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const a of addresses || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      // Sanal adaptörler geride kalır, ev/ofis ağı (192.168) öne geçer.
      let score = 0;
      // VirtualBox kartı Windows'ta "Ethernet 2" gibi görünür: MAC ve alt ağdan tanınır.
      if (VIRTUAL.test(name) || String(a.mac).startsWith('0a:00:27') || a.address.startsWith('192.168.56.')) score -= 10;
      if (a.address.startsWith('192.168.')) score += 2;
      else if (a.address.startsWith('10.')) score += 1;
      found.push({ address: a.address, score });
    }
  }
  found.sort((a, b) => b.score - a.score);
  return found.length ? found[0].address : null;
}

function parseOrigin(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

// Sıra: PUBLIC_URL, localhost olmayan host origin'i, yerel ağ IP'si.
function joinUrl({ publicUrl, origin, ip, port }) {
  let base = null;
  const fromEnv = parseOrigin(publicUrl);
  const fromHost = parseOrigin(origin);
  if (fromEnv) base = fromEnv.href.replace(/\/+$/, '');
  else if (fromHost && !LOCAL_HOSTS.has(fromHost.hostname)) base = fromHost.origin;
  else if (ip) base = `http://${ip}:${port}`;
  return base ? `${base}/controller` : null;
}

module.exports = { joinUrl, lanIp };
