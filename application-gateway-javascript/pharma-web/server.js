const express = require('express');
const grpc = require('@grpc/grpc-js');
const { connect, hash, signers } = require('@hyperledger/fabric-gateway');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { TextDecoder } = require('node:util');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const channelName = process.env.CHANNEL_NAME || 'mychannel';
const chaincodeName = process.env.CHAINCODE_NAME || 'pharma';
const mspId = process.env.MSP_ID || 'Org1MSP';
const pharmaRoot = path.resolve(__dirname, '..', '..', '..');
const cryptoPath = process.env.CRYPTO_PATH || path.join(pharmaRoot, 'test-network', 'organizations', 'peerOrganizations', 'org1.example.com');
const keyDirectoryPath = process.env.KEY_DIRECTORY_PATH || path.join(cryptoPath, 'users', 'User1@org1.example.com', 'msp', 'keystore');
const certDirectoryPath = process.env.CERT_DIRECTORY_PATH || path.join(cryptoPath, 'users', 'User1@org1.example.com', 'msp', 'signcerts');
const tlsCertPath = process.env.TLS_CERT_PATH || path.join(cryptoPath, 'peers', 'peer0.org1.example.com', 'tls', 'ca.crt');
const peerEndpoint = process.env.PEER_ENDPOINT || 'localhost:7051';
const peerHostAlias = process.env.PEER_HOST_ALIAS || 'peer0.org1.example.com';
const decoder = new TextDecoder();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let gateway;
let client;
let contract;

async function connectToFabric() {
  const tlsRootCert = await fs.readFile(tlsCertPath);
  client = new grpc.Client(peerEndpoint, grpc.credentials.createSsl(tlsRootCert), {
    'grpc.ssl_target_name_override': peerHostAlias,
  });

  const certPath = await firstFile(certDirectoryPath);
  const keyPath = await firstFile(keyDirectoryPath);

  const identity = { mspId, credentials: await fs.readFile(certPath) };
  const signer = signers.newPrivateKeySigner(crypto.createPrivateKey(await fs.readFile(keyPath)));

  gateway = connect({
    client,
    identity,
    signer,
    hash: hash.sha256,
    evaluateOptions: () => ({ deadline: Date.now() + 5000 }),
    endorseOptions: () => ({ deadline: Date.now() + 15000 }),
    submitOptions: () => ({ deadline: Date.now() + 5000 }),
    commitStatusOptions: () => ({ deadline: Date.now() + 60000 }),
  });

  contract = gateway.getNetwork(channelName).getContract(chaincodeName);
}

async function firstFile(dir) {
  const files = await fs.readdir(dir);
  if (!files[0]) throw new Error(`No files in directory: ${dir}`);
  return path.join(dir, files[0]);
}
function shortTxId(txId) {
  if (!txId) return '';
  return `${txId.slice(0, 8)}...${txId.slice(-6)}`;
}
function toNumber(value) {
  if (value == null) return 0;

  if (typeof value === 'object' && value.low !== undefined) {
    return Number(value.low);
  }

  return Number(value);
}

function formatTimestamp(timestamp) {
  if (!timestamp) return null;

  const seconds = toNumber(timestamp.seconds);

  return new Date(seconds * 1000).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour12: false
  });
}


async function evaluateJson(fn, ...args) {
  const result = await contract.evaluateTransaction(fn, ...args);
  const text = decoder.decode(result);
  try { return JSON.parse(text); } catch { return text; }
}

async function submit(fn, ...args) {
  const result = await contract.submitTransaction(fn, ...args);
  const text = decoder.decode(result);
  try { return JSON.parse(text); } catch { return text; }
}

function requireFields(body, fields) {
  for (const field of fields) {
    if (body[field] === undefined || body[field] === null || String(body[field]).trim() === '') {
      const err = new Error(`Missing field: ${field}`);
      err.status = 400;
      throw err;
    }
  }
}

app.get('/api/health', (req, res) => {
  res.json({ ok: Boolean(contract), channel: channelName, chaincode: chaincodeName });
});

app.get('/api/medicines', async (req, res) => {
  try { res.json(await evaluateJson('GetAllMedicines')); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/medicines/:serial', async (req, res) => {
  try { res.json(await evaluateJson('GetMedicine', req.params.serial)); }
  catch (err) { res.status(404).json({ error: err.message }); }
});

app.get('/api/medicines/:serial/history', async (req, res) => {
  try {
    const history = await evaluateJson(
      'GetMedicineHistory',
      req.params.serial
    );

    const formattedHistory = history.map(item => ({
      ...item,
      txId: shortTxId(
        item.txId || item.TxID || item.transactionId
      ),
      timestamp: formatTimestamp(item.timestamp)
    }));

    res.json(formattedHistory);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

app.post('/api/medicines/register', async (req, res) => {
  try {
    requireFields(req.body, ['serialNumber', 'batchNumber', 'productName', 'manufacturer', 'expiryDate']);
    const data = await submit('RegisterMedicine', req.body.serialNumber, req.body.batchNumber, req.body.productName, req.body.manufacturer, req.body.expiryDate);
    res.json(data);
  } catch (err) { res.status(err.status || 400).json({ error: err.message }); }
});

app.post('/api/medicines/verify', async (req, res) => {
  try {
    requireFields(req.body, ['serialNumber', 'batchNumber']);
    res.json(await evaluateJson('VerifyMedicine', req.body.serialNumber, req.body.batchNumber));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/medicines/transfer', async (req, res) => {
  try {
    requireFields(req.body, ['serialNumber', 'newOwner']);
    res.json(await submit('TransferMedicine', req.body.serialNumber, req.body.newOwner));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/medicines/recall', async (req, res) => {
  try {
    requireFields(req.body, ['serialNumber', 'reason']);
    res.json(await submit('RecallMedicine', req.body.serialNumber, req.body.reason));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.get('/*splat', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

connectToFabric()
  .then(() => {
    app.listen(PORT, () => console.log(`Pharma web app: http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('Failed to connect to Fabric:', err);
    process.exitCode = 1;
  });

process.on('SIGINT', () => {
  if (gateway) gateway.close();
  if (client) client.close();
  process.exit(0);
});
