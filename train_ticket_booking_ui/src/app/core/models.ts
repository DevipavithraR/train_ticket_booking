export interface Profile { userId: number; fullName: string; email: string; roles: string[]; permissions: string[]; }
export interface Station { stationId: number; stationCode: string; stationName: string; city: string; state: string; active: boolean; }
export interface ClassOption { coachType: string; availableSeats: number; fare: number; }
export interface SearchResult { trainId: number; trainNumber: string; trainName: string; departure: string; arrival: string; distanceKm: number; classes: ClassOption[]; }
export interface Booking {
  bookingId: number; pnr: string; bookingStatus: string; trainNumber: string; trainName: string;
  sourceStation: string; destinationStation: string; travelClass: string; departureAt: string; totalFare: number;
  holdExpiresAt: string; bookedAt: string; paymentStatus: string; refundStatus: string | null; refundAmount: number | null;
}
export interface Passenger { passengerName: string; age: number; gender: string; coachNumber: string; seatNumber: number; berthType: string; passengerStatus: string; }
export interface BookingDetail { booking: Booking; passengers: Passenger[]; ownedByCaller: boolean; }
export interface Train { trainId: number; trainNumber: string; trainName: string; trainType: string; status: string; }
export interface Stop { stationId: number | null; arrivalTime: string | null; departureTime: string | null; dayOffset: number; distanceKm: number; }
export interface Coach { coachNumber: string; coachType: string; totalSeats: number; }
export interface TrainDetail { train: Train; stops: Stop[]; coaches: Coach[]; }
export interface Schedule { scheduleId: number; startDate: string; endDate: string; operatingDays: string; status: string; }
export interface FareRule { coachType: string; ratePerKm: number; minimumFare: number; reservationCharge: number; otherCharge: number; }
export interface User { userId: number; fullName: string; email: string; phone: string; status: string; }
export interface Role { roleId: number; roleCode: string; roleName: string; description: string; status: boolean; }
export interface Permission { permissionId: number; permissionCode: string; permissionName: string; moduleName: string; description: string; status: boolean; }
export interface ApiRule { endpointId: number; endpointName: string; httpMethod: string; urlPattern: string; isPublic: boolean; status: boolean; permissionIds: number[]; }
export interface Refund { refundId: number; pnr: string; amount: number; refundAmount: number; refundStatus: string; }
export interface Report {
  totals: { confirmedBookings: number; cancelledBookings: number; grossRevenue: number; refundedAmount: number; pendingRefunds: number };
  occupancy: { trainNumber: string; trainName: string; journeyDate: string; passengers: number; totalSeats: number }[];
}
export interface AuditEntry { auditId: number; userEmail: string; action: string; entityType: string; entityId: number; oldValue: string; newValue: string; createdAt: string; }
