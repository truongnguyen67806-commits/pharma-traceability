
'use strict';

const { expect } = require('chai');
const AssetTransfer = require('../lib/assetTransfer');

describe('Pharmaceutical Traceability Tests', function () {
    let contract;
    let ctx;
    let states;
    let events;
    let history;

    function createIterator(items) {
        let index = 0;

        return {
            next: async () => {
                if (index >= items.length) {
                    return { done: true };
                }

                return {
                    done: false,
                    value: items[index++]
                };
            },
            close: async () => {}
        };
    }

    function futureDate() {
        const date = new Date();
        date.setUTCDate(date.getUTCDate() + 365);
        return date.toISOString().slice(0, 10);
    }

    function pastDate() {
        return '2000-01-01';
    }

    function medicineData(serial = 'MED001', expiry = futureDate()) {
        return {
            serial,
            batch: 'BATCH001',
            name: 'Paracetamol',
            manufacturer: 'ABC Pharma',
            expiry
        };
    }

    async function registerMedicine(data = medicineData()) {
        return contract.RegisterMedicine(
            ctx,
            data.serial,
            data.batch,
            data.name,
            data.manufacturer,
            data.expiry
        );
    }

    beforeEach(function () {
        contract = new AssetTransfer();
        states = {};
        events = [];
        history = {};

        ctx = {
            stub: {
                getState: async (key) => {
                    return states[key] || Buffer.from('');
                },

                putState: async (key, value) => {
                    states[key] = Buffer.from(value);
                },

                getTxID: () => 'TX123456',

                getTxTimestamp: () => ({
                    seconds: { low: 1000, high: 0 },
                    nanos: 0
                }),

                setEvent: (name, payload) => {
                    events.push({ name, payload });
                },

                getStateByRange: async () => {
                    const values = Object.entries(states).map(([key, value]) => ({
                        key,
                        value: Buffer.from(value)
                    }));

                    return createIterator(values);
                },

                getHistoryForKey: async (key) => {
                    return createIterator(history[key] || []);
                }
            }
        };
    });

    describe('RegisterMedicine', function () {
        it('registers medicine successfully', async function () {
            const result = JSON.parse(await registerMedicine());

            expect(result.SerialNumber).to.equal('MED001');
            expect(result.Status).to.equal('VALID');
            expect(result.CurrentOwner).to.equal('ABC Pharma');
            expect(events[0].name).to.equal('MedicineRegistered');
        });

        it('rejects missing registration fields', async function () {
            try {
                await contract.RegisterMedicine(
                    ctx,
                    '',
                    'BATCH001',
                    'Paracetamol',
                    'ABC Pharma',
                    futureDate()
                );

                expect.fail('Expected registration error');
            } catch (err) {
                expect(err.message).to.equal(
                    'All medicine registration fields are required'
                );
            }
        });

        it('rejects duplicate serial number', async function () {
            await registerMedicine();

            try {
                await registerMedicine();
                expect.fail('Expected duplicate error');
            } catch (err) {
                expect(err.message).to.include('already exists');
            }
        });

        it('rejects invalid expiry date format', async function () {
            try {
                await registerMedicine({
                    ...medicineData(),
                    expiry: '31-12-2030'
                });

                expect.fail('Expected date format error');
            } catch (err) {
                expect(err.message).to.equal(
                    'expiryDate must use YYYY-MM-DD format'
                );
            }
        });
    });

    describe('GetMedicine', function () {
        it('returns an existing medicine', async function () {
            await registerMedicine();

            const result = JSON.parse(
                await contract.GetMedicine(ctx, 'MED001')
            );

            expect(result.ProductName).to.equal('Paracetamol');
        });

        it('rejects a nonexistent medicine', async function () {
            try {
                await contract.GetMedicine(ctx, 'UNKNOWN');
                expect.fail('Expected not found error');
            } catch (err) {
                expect(err.message).to.include('does not exist');
            }
        });
    });

    describe('MedicineExists', function () {
        it('returns true when medicine exists', async function () {
            await registerMedicine();

            expect(
                await contract.MedicineExists(ctx, 'MED001')
            ).to.equal(true);
        });

        it('returns false when medicine does not exist', async function () {
            expect(
                await contract.MedicineExists(ctx, 'UNKNOWN')
            ).to.equal(false);
        });
    });

    describe('TransferMedicine', function () {
        it('transfers medicine to a new owner', async function () {
            await registerMedicine();

            const result = JSON.parse(
                await contract.TransferMedicine(
                    ctx,
                    'MED001',
                    'XYZ Distributor'
                )
            );

            expect(result.From).to.equal('ABC Pharma');
            expect(result.To).to.equal('XYZ Distributor');
            expect(events[0].name).to.equal('MedicineRegistered');
            expect(events[1].name).to.equal('MedicineTransferred');

            const updated = JSON.parse(
                await contract.GetMedicine(ctx, 'MED001')
            );

            expect(updated.CurrentOwner).to.equal('XYZ Distributor');
        });

        it('rejects missing new owner', async function () {
            try {
                await contract.TransferMedicine(ctx, 'MED001', '');
                expect.fail('Expected owner error');
            } catch (err) {
                expect(err.message).to.equal('newOwner is required');
            }
        });

        it('rejects transfer of recalled medicine', async function () {
            await registerMedicine();

            await contract.RecallMedicine(
                ctx,
                'MED001',
                'Safety issue'
            );

            try {
                await contract.TransferMedicine(
                    ctx,
                    'MED001',
                    'New Owner'
                );

                expect.fail('Expected invalid status error');
            } catch (err) {
                expect(err.message).to.include('is not valid');
            }
        });

        it('rejects transfer of expired medicine', async function () {
            await registerMedicine({
                ...medicineData(),
                expiry: pastDate()
            });

            try {
                await contract.TransferMedicine(
                    ctx,
                    'MED001',
                    'New Owner'
                );

                expect.fail('Expected expired medicine error');
            } catch (err) {
                expect(err.message).to.include('is expired');
            }
        });
    });

    describe('VerifyMedicine', function () {
        it('verifies valid medicine', async function () {
            await registerMedicine();

            const result = JSON.parse(
                await contract.VerifyMedicine(
                    ctx,
                    'MED001',
                    'BATCH001'
                )
            );

            expect(result.valid).to.equal(true);
            expect(result.reason).to.equal('VALID');
        });

        it('rejects unknown serial number', async function () {
            const result = JSON.parse(
                await contract.VerifyMedicine(
                    ctx,
                    'UNKNOWN',
                    'BATCH001'
                )
            );

            expect(result.valid).to.equal(false);
            expect(result.reason).to.equal('SERIAL_NOT_FOUND');
        });

        it('rejects incorrect batch number', async function () {
            await registerMedicine();

            const result = JSON.parse(
                await contract.VerifyMedicine(
                    ctx,
                    'MED001',
                    'WRONG'
                )
            );

            expect(result.valid).to.equal(false);
            expect(result.reason).to.equal('BATCH_MISMATCH');
        });

        it('rejects recalled medicine', async function () {
            await registerMedicine();

            await contract.RecallMedicine(
                ctx,
                'MED001',
                'Quality problem'
            );

            const result = JSON.parse(
                await contract.VerifyMedicine(
                    ctx,
                    'MED001',
                    'BATCH001'
                )
            );

            expect(result.valid).to.equal(false);
            expect(result.reason).to.equal('RECALLED');
        });

        it('rejects expired medicine', async function () {
            await registerMedicine({
                ...medicineData(),
                expiry: pastDate()
            });

            const result = JSON.parse(
                await contract.VerifyMedicine(
                    ctx,
                    'MED001',
                    'BATCH001'
                )
            );

            expect(result.valid).to.equal(false);
            expect(result.reason).to.equal('EXPIRED');
        });
    });

    describe('RecallMedicine', function () {
        it('recalls medicine with a reason', async function () {
            await registerMedicine();

            const result = JSON.parse(
                await contract.RecallMedicine(
                    ctx,
                    'MED001',
                    'Quality issue'
                )
            );

            expect(result.Status).to.equal('RECALLED');
            expect(result.RecallReason).to.equal('Quality issue');
            expect(events[1].name).to.equal('MedicineRecalled');
        });

        it('uses default reason when reason is missing', async function () {
            await registerMedicine();

            const result = JSON.parse(
                await contract.RecallMedicine(ctx, 'MED001', '')
            );

            expect(result.RecallReason).to.equal('No reason provided');
        });

        it('rejects recall of nonexistent medicine', async function () {
            try {
                await contract.RecallMedicine(
                    ctx,
                    'UNKNOWN',
                    'Reason'
                );

                expect.fail('Expected not found error');
            } catch (err) {
                expect(err.message).to.include('does not exist');
            }
        });
    });

    describe('GetMedicineHistory', function () {
        it('returns medicine transaction history', async function () {
            await registerMedicine();

            history.MED001 = [{
                txId: 'TX001',
                timestamp: '2026-12-17',
                isDelete: false,
                value: Buffer.from(JSON.stringify({
                    SerialNumber: 'MED001'
                }))
            }];

            const result = JSON.parse(
                await contract.GetMedicineHistory(ctx, 'MED001')
            );

            expect(result).to.have.length(1);
            expect(result[0].TxID).to.equal('TX001');
            expect(result[0].Value.SerialNumber).to.equal('MED001');
        });

        it('handles non-JSON history values and deleted records', async function () {
            await registerMedicine();

            history.MED001 = [
                {
                    txId: 'TX002',
                    timestamp: '2026-12-17',
                    isDelete: false,
                    value: Buffer.from('plain-text')
                },
                {
                    txId: 'TX003',
                    timestamp: '2026-12-18',
                    isDelete: true,
                    value: Buffer.from('')
                }
            ];

            const result = JSON.parse(
                await contract.GetMedicineHistory(ctx, 'MED001')
            );

            expect(result[0].Value).to.equal('plain-text');
            expect(result[1].Value).to.equal(null);
            expect(result[1].IsDelete).to.equal(true);
        });

        it('rejects history lookup for nonexistent medicine', async function () {
            try {
                await contract.GetMedicineHistory(ctx, 'UNKNOWN');
                expect.fail('Expected history error');
            } catch (err) {
                expect(err.message).to.include('does not exist');
            }
        });
    });

    describe('GetAllMedicines', function () {
        it('returns all registered medicines', async function () {
            await registerMedicine();

            await registerMedicine({
                ...medicineData('MED002'),
                batch: 'BATCH002'
            });

            const result = JSON.parse(
                await contract.GetAllMedicines(ctx)
            );

            expect(result).to.have.length(2);
        });

        it('handles non-JSON ledger values', async function () {
            states.INVALID = Buffer.from('plain-text');

            const result = JSON.parse(
                await contract.GetAllMedicines(ctx)
            );

            expect(result).to.include('plain-text');
        });
    });

    describe('isExpired', function () {
        it('returns true for expired date', function () {
            expect(contract.isExpired(pastDate())).to.equal(true);
        });

        it('returns false for future date', function () {
            expect(contract.isExpired(futureDate())).to.equal(false);
        });
    });
});
