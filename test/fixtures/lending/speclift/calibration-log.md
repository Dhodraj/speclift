# Calibration log

> Append only. Every verdict against the frozen source, in order.
> A rejected detector is evidence about the checker, so it is kept.

- 2026-12-19T10:28:05.395Z `loan_history:row-order-follows-the-database` rejected: asserts nothing a run could contradict
- 2026-12-19T10:28:05.554Z `card_check:letters-in-a-card-number` rejected: the THEN records that what the runtime does with a letter was not established
- 2026-12-19T10:28:05.728Z `due_date:a-fault-in-the-helper-library-reaches-the-caller` rejected: the THEN records that what the helper library raises was not established
- 2026-12-19T10:28:05.902Z `fine_amount:commented-out-desk-code` rejected: this is a structural rule about the target, not a behaviour of the source. It is INV-3
- 2026-12-19T10:28:06.549Z `loan_history:a-loan-never-returned-is-written-with-an-empty-return-date` calibrated
- 2026-12-19T10:28:06.712Z `loan_history:a-member-who-never-borrowed-answers-nothing` calibrated
- 2026-12-19T10:28:06.872Z `loan_history:a-members-history-runs-its-fixed-statement` calibrated
- 2026-12-19T10:28:07.032Z `loan_history:a-title-holding-a-comma-is-not-quoted` calibrated
- 2026-12-19T10:28:07.831Z `due_date:a-dvd-is-due-after-7-days` calibrated
- 2026-12-19T10:28:08.153Z `due_date:a-loan-never-returned-is-written-with-an-empty-return-date` calibrated
- 2026-12-19T10:28:08.800Z `due_date:an-unknown-item-type-answers-with-a-success` calibrated
- 2026-12-19T10:28:09.151Z `due_date:the-item-type-is-bound-as-a-parameter` calibrated
- 2026-12-19T10:28:10.193Z `fine_amount:a-database-error-is-the-answer` calibrated
- 2026-12-19T10:28:10.390Z `fine_amount:a-fine-never-exceeds-the-replacement-cost` calibrated
- 2026-12-19T10:28:10.835Z `fine_amount:loan-not-yet-due` calibrated
- 2026-12-19T10:28:11.016Z `fine_amount:no-such-loan` calibrated
- 2026-12-19T10:28:11.193Z `fine_amount:returned-the-day-after-the-due-date` calibrated
- 2026-12-19T10:28:11.739Z `card_check:a-check-of-ten-is-written-as-x` calibrated
- 2026-12-19T10:28:11.905Z `card_check:an-empty-string` calibrated
- 2026-12-19T10:28:12.075Z `card_check:failure-at-the-boundary` calibrated
- 2026-12-19T10:28:12.241Z `card_check:first-digit-weighs-10` calibrated
- 2026-12-19T10:28:12.404Z `card_check:no-input-at-all` calibrated
- 2026-12-19T10:28:12.586Z `card_check:the-weight-of-each-position` calibrated
- 2026-12-19T10:28:12.914Z rule `INV-1` vacuous: there is no target code yet, so nothing violates it. Recalibrate once the target has code.
- 2026-12-19T10:28:13.074Z rule `INV-2` vacuous: there is no target code yet, so nothing violates it. Recalibrate once the target has code.
- 2026-12-19T10:28:13.234Z rule `INV-3` vacuous: there is no target code yet, so nothing violates it. Recalibrate once the target has code.
- 2026-12-19T10:28:13.404Z rule `INV-4` vacuous: there is no target code yet, so nothing violates it. Recalibrate once the target has code.
- 2026-12-19T10:28:15.662Z rule `TM-LAYERS` holds
- 2026-12-19T10:28:15.836Z rule `TM-IO` holds
- 2026-12-19T10:28:16.008Z rule `TM-PORTS` holds
- 2026-12-19T10:28:16.183Z rule `TM-THROW` holds
- 2026-12-19T10:28:16.367Z rule `TM-RESULT` holds
- 2026-12-19T10:28:16.535Z rule `TM-TYPES` holds
- 2026-12-19T10:28:16.705Z rule `TM-DEPS` holds
