# Logistics Lifecycle

`Farmer requirement -> Pool formation -> Pool membership -> Transporter quote -> Quote acceptance -> Vehicle assignment -> Trip -> Pickup -> Delivery -> Sale -> Payout`

## Trip Status Transitions (`transport_trips.status` in `016`)
`REQUESTED -> GROUP_FORMING -> POOL_READY -> VEHICLE_SEARCHING -> QUOTATION_RECEIVED -> BOOKING_CONFIRMED -> PICKUP_IN_PROGRESS -> IN_TRANSIT -> DELIVERED -> SETTLED`
Failure/terminal states: `CANCELLED`, `FAILED`, `TIMED_OUT`.
