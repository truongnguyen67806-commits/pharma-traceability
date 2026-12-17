# Pharmaceutical Traceability System

A pharmaceutical traceability application built with Hyperledger Fabric.

## Main Features

- Register medicines with serial number and batch number.
- Verify medicine authenticity and expiry status.
- Transfer medicine ownership between participants.
- Recall medicines.
- View medicine details and transaction history.
- Record medicine transfers on the Hyperledger Fabric ledger.

## Project Structure

- `chaincode/`: Hyperledger Fabric pharmaceutical smart contract.
- `application-gateway-javascript/pharma-web/`: Web application.
- `docs/`: Project requirements.

## Requirements

- Node.js 20 or later
- Docker Desktop
- Hyperledger Fabric test network

## Chaincode

Go to the chaincode directory:

    cd chaincode
    npm install

## Web Application

Go to the application directory:

    cd application-gateway-javascript
    npm install
    node pharma-web/server.js

Open:

    http://localhost:3000

The Fabric network must be running and the connection configuration must point to the correct Fabric network.
