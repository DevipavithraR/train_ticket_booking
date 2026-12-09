export interface Profile { userId: number; fullName: string; email: string; roles: string[]; permissions: string[]; }
export interface UserProfile { userId: number; fullName: string; email: string; phone: string | null; emailNotifications: boolean; }
export interface SavedPassenger { savedPassengerId: number; name: string; age: number; gender: Gender; berthPreference: string | null; }
export type Gender = 'MALE' | 'FEMALE' | 'OTHER';
export interface Station { stationId: number; stationCode: string; stationName: string; city: string; state: string; active: boolean; }
export interface ClassOption { coachType: string; availableSeats: number; fare: number; }
export interface SearchResult { trainId: number; trainNumber: string; trainName: string; departure: string; arrival: string; distanceKm: number; classes: ClassOption[]; }
export interface Leg { trainNumber: string; trainName: string; trainId: number; from: string; to: string; departure: string; arrival: string; }
export interface Itinerary { legs: Leg[]; transfers: number; totalMinutes: number; layoverMinutes: number; }
export interface SeatView { seatId: number; coachNumber: string; coachType: string; seatNumber: number; berthType: string; available: boolean; }
export interface Quote { perPassenger: { base: number; reservation: number; other: number; quotaSurcharge: number; total: number }; passengers: number; total: number; quota: string; }
export type Quota = 'GENERAL' | 'TATKAL' | 'LADIES';
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'FAILED' | 'EXPIRED' | 'PARTIALLY_CANCELLED' | 'WAITLISTED';
export interface Booking {
  bookingId: number; pnr: string; bookingStatus: BookingStatus | string; trainNumber: string; trainName: string;
  sourceStation: string; destinationStation: string; travelClass: string; quota?: string; departureAt: string; totalFare: number;
  holdExpiresAt: string | null; bookedAt: string; paymentStatus: string; refundStatus: string | null; refundAmount: number | null;
  waitlistPosition?: number | null;
}
export interface Passenger {
  passengerId: number; passengerName: string; age: number; gender: string; coachNumber: string | null; seatNumber: number | null;
  berthType: string | null; passengerStatus: string; fare: number;
}
export interface BookingDetail { booking: Booking; passengers: Passenger[]; ownedByCaller: boolean; }
export interface TrackingEvent { eventType: string; at: string; detail: string; }
export interface Notification { notificationId: number; eventType: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string; }
export interface NotificationPage { items: Notification[]; unread: number; next: string; }
export interface TrainRun { trainRunId: number; journeyDate: string; status: string; delayMinutes: number; statusNote: string | null; passengers: number; }
export interface OutboxEvent { eventId: number; eventType: string; aggregateType: string; aggregateId: number; recipientId: number | null; payload: string; status: string; attempts: number; lastError: string | null; createdAt: string; }
export interface Dashboard {
  daily: { day: string; bookings: number; revenue: number }[];
  topRoutes: { route: string; passengers: number }[];
  funnel: { created: number; confirmed: number; cancelled: number; expiredOrFailed: number; waitlisted: number };
  openWaitlist: number; deadEvents: number;
}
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
