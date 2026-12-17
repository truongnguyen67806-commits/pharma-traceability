/*
 * Pharmaceutical Traceability Chaincode
 * Based on Hyperledger Fabric asset-transfer-basic sample.
 * Requirements covered:
 * R1 - Manufacturer -> Distributor -> Pharmacy traceability
 * R2 - Serial number / batch validation
 * R3 - Detect invalid / expired / recalled products
 * R4 - Delivery / custody history
 */
'use strict';

const stringify = require('json-stringify-deterministic');
const sortKeysRecursive = require('sort-keys-recursive');
const { Contract } = require('fabric-contract-api');

class AssetTransfer extends Contract {

    async RegisterMedicine(ctx, serialNumber, batchNumber, productName, manufacturer, expiryDate) {
        if (!serialNumber || !batchNumber || !productName || !manufacturer || !expiryDate) {
            throw new Error('All medicine registration fields are required');
        }

        if (await this.MedicineExists(ctx, serialNumber)) {
            throw new Error(`Medicine serial ${serialNumber} already exists`);
        }

        if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
            throw new Error('expiryDate must use YYYY-MM-DD format');
        }

        const medicine = {
            SerialNumber: serialNumber,
            BatchNumber: batchNumber,
            ProductName: productName,
            Manufacturer: manufacturer,
            CurrentOwner: manufacturer,
            Status: 'VALID',
            ExpiryDate: expiryDate,
            CreatedAtTx: ctx.stub.getTxID(),
        };

        await ctx.stub.putState(serialNumber, Buffer.from(stringify(sortKeysRecursive(medicine))));
        ctx.stub.setEvent('MedicineRegistered', Buffer.from(JSON.stringify(medicine)));
        return JSON.stringify(medicine);
    }

    async GetMedicine(ctx, serialNumber) {
        const medicineJSON = await ctx.stub.getState(serialNumber);
        if (!medicineJSON || medicineJSON.length === 0) {
            throw new Error(`Medicine serial ${serialNumber} does not exist`);
        }
        return medicineJSON.toString();
    }

    async TransferMedicine(ctx, serialNumber, newOwner) {
        if (!newOwner) {
            throw new Error('newOwner is required');
        }

        const medicine = JSON.parse(await this.GetMedicine(ctx, serialNumber));
        const oldOwner = medicine.CurrentOwner;

        if (medicine.Status !== 'VALID') {
            throw new Error(`Medicine ${serialNumber} is not valid (status: ${medicine.Status})`);
        }

        if (this.isExpired(medicine.ExpiryDate)) {
            medicine.Status = 'EXPIRED';
            await ctx.stub.putState(serialNumber, Buffer.from(stringify(sortKeysRecursive(medicine))));
            throw new Error(`Medicine ${serialNumber} is expired`);
        }

        medicine.CurrentOwner = newOwner;
        await ctx.stub.putState(serialNumber, Buffer.from(stringify(sortKeysRecursive(medicine))));

        const delivery = {
            SerialNumber: serialNumber,
            From: oldOwner,
            To: newOwner,
            TxID: ctx.stub.getTxID(),
            Timestamp: ctx.stub.getTxTimestamp(),
        };
        ctx.stub.setEvent('MedicineTransferred', Buffer.from(JSON.stringify(delivery)));
        return JSON.stringify(delivery);
    }

    async VerifyMedicine(ctx, serialNumber, batchNumber) {
        const medicineJSON = await ctx.stub.getState(serialNumber);
        if (!medicineJSON || medicineJSON.length === 0) {
            return JSON.stringify({ valid: false, reason: 'SERIAL_NOT_FOUND', serialNumber });
        }

        const medicine = JSON.parse(medicineJSON.toString());
        if (medicine.BatchNumber !== batchNumber) {
            return JSON.stringify({ valid: false, reason: 'BATCH_MISMATCH', serialNumber, expectedBatch: medicine.BatchNumber, providedBatch: batchNumber });
        }

        if (medicine.Status === 'RECALLED') {
            return JSON.stringify({ valid: false, reason: 'RECALLED', serialNumber, batchNumber });
        }

        if (this.isExpired(medicine.ExpiryDate)) {
            return JSON.stringify({ valid: false, reason: 'EXPIRED', serialNumber, batchNumber });
        }

        return JSON.stringify({ valid: true, reason: 'VALID', serialNumber, batchNumber, currentOwner: medicine.CurrentOwner });
    }

    async RecallMedicine(ctx, serialNumber, reason) {
        const medicine = JSON.parse(await this.GetMedicine(ctx, serialNumber));
        medicine.Status = 'RECALLED';
        medicine.RecallReason = reason || 'No reason provided';
        medicine.RecalledAtTx = ctx.stub.getTxID();
        await ctx.stub.putState(serialNumber, Buffer.from(stringify(sortKeysRecursive(medicine))));
        ctx.stub.setEvent('MedicineRecalled', Buffer.from(JSON.stringify(medicine)));
        return JSON.stringify(medicine);
    }

    async MedicineExists(ctx, serialNumber) {
        const medicineJSON = await ctx.stub.getState(serialNumber);
        return Boolean(medicineJSON && medicineJSON.length > 0);
    }

    async GetMedicineHistory(ctx, serialNumber) {
        const exists = await this.MedicineExists(ctx, serialNumber);
        if (!exists) {
            throw new Error(`Medicine serial ${serialNumber} does not exist`);
        }

        const iterator = await ctx.stub.getHistoryForKey(serialNumber);
        const history = [];
        let result = await iterator.next();

        while (!result.done) {
            const item = result.value;
            let value = null;
            if (item.value && item.value.length > 0) {
                try {
                    value = JSON.parse(item.value.toString('utf8'));
                } catch (e) {
                    value = item.value.toString('utf8');
                }
            }
            history.push({
                TxID: item.txId,
                Timestamp: item.timestamp,
                IsDelete: item.isDelete,
                Value: value,
            });
            result = await iterator.next();
        }

        await iterator.close();
        return JSON.stringify(history);
    }

    async GetAllMedicines(ctx) {
        const results = [];
        const iterator = await ctx.stub.getStateByRange('', '');
        let result = await iterator.next();
        while (!result.done) {
            try {
                results.push(JSON.parse(result.value.value.toString('utf8')));
            } catch (e) {
                results.push(result.value.value.toString('utf8'));
            }
            result = await iterator.next();
        }
        await iterator.close();
        return JSON.stringify(results);
    }

    isExpired(expiryDate) {
        const expiry = new Date(`${expiryDate}T23:59:59Z`);
        return expiry < new Date();
    }
}

module.exports = AssetTransfer;
