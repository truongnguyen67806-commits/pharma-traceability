# Pharmaceutical Traceability Requirements

## R1 - Traceability Manufacturer -> Distributor -> Pharmacy
- RegisterMedicine creates a medicine record with manufacturer as CurrentOwner.
- TransferMedicine records ownership/custody changes.

## R2 - Serial number and batch validation
- SerialNumber is the ledger key and must be unique.
- BatchNumber is stored with each medicine.
- VerifyMedicine checks both serial number and batch number.

## R3 - Invalid / expired / recalled product detection
- VerifyMedicine returns invalid when serial is missing, batch mismatches, product is expired, or status is RECALLED.
- RecallMedicine marks a medicine as RECALLED.
- TransferMedicine refuses invalid or expired medicine.

## R4 - Delivery history
- GetMedicineHistory reads Fabric ledger history for a serial number.
- Each history record contains TxID, timestamp, delete flag, and the medicine state.
- TransferMedicine also emits a MedicineTransferred event.
