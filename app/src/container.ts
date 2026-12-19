import type pg from 'pg';
import { config } from './config';
import type { CareOperations } from './contracts/care';
import type { PharmacyGateway } from './contracts/pharmacy';
import { EventBus } from './events/EventBus';
import { ActivityLogObserver } from './events/observers/ActivityLogObserver';
import { AuditObserver } from './events/observers/AuditObserver';
import { NotificationObserver } from './events/observers/NotificationObserver';
import { PharmacyDispatchObserver } from './events/observers/PharmacyDispatchObserver';
import { PgTransactionRunner } from './infrastructure/db/PgTransactionRunner';
import { CircuitBreaker } from './integration/CircuitBreaker';
import { FarmaRedAdminClient } from './integration/farmared/FarmaRedAdminClient';
import { FarmaRedApiClient } from './integration/farmared/FarmaRedApiClient';
import { FarmaRedPharmacyAdapter } from './integration/farmared/FarmaRedPharmacyAdapter';
import { LocalPharmacyGateway } from './integration/LocalPharmacyGateway';
import { ResilientPharmacyGateway } from './integration/ResilientPharmacyGateway';
import { ConsoleNotificationChannel, SimulatedEmailChannel } from './notifications/channels';
import { PgAppointmentRepository } from './repositories/PgAppointmentRepository';
import { PgAuditRepository } from './repositories/PgAuditRepository';
import { PgDoctorRepository } from './repositories/PgDoctorRepository';
import { PgMedicineRepository } from './repositories/PgMedicineRepository';
import { PgPatientRepository } from './repositories/PgPatientRepository';
import { PgPrescriptionRepository } from './repositories/PgPrescriptionRepository';
import { PgUserDirectory } from './repositories/PgUserDirectory';
import { AppointmentService } from './services/AppointmentService';
import { CatalogService } from './services/CatalogService';
import { ClinicalCareService } from './services/ClinicalCareService';
import { ClinicalCareServiceProxy } from './services/ClinicalCareServiceProxy';
import { ConsistencyChecker } from './services/ConsistencyChecker';
import { DemoScenarioService } from './services/DemoScenarioService';
import { PatientService } from './services/PatientService';
import { PharmacyDispatchService } from './services/PharmacyDispatchService';
import { AppointmentValidator, CareCommandValidator, PatientValidator } from './services/validation';

/**
 * COMPOSITION ROOT (Dependency Inversion).
 * The ONLY place that knows the concrete classes. Everything else
 * depends on contracts. Replacing PostgreSQL, the pharmacy provider or
 * the notification channels is done here, without touching business logic.
 */
export function buildContainer(pool: pg.Pool) {
  // Repositories (concrete PostgreSQL details)
  const patients = new PgPatientRepository();
  const doctors = new PgDoctorRepository();
  const appointments = new PgAppointmentRepository();
  const medicines = new PgMedicineRepository();
  const prescriptions = new PgPrescriptionRepository();
  const audit = new PgAuditRepository(pool);
  const users = new PgUserDirectory(pool);
  const txRunner = new PgTransactionRunner(pool, 'READ COMMITTED');

  // External integration: Adapter + Circuit Breaker
  const breaker = new CircuitBreaker('farmared', config.circuitBreaker.failureThreshold, config.circuitBreaker.openTimeoutMs);
  const provider: PharmacyGateway =
    config.pharmacy.provider === 'local'
      ? new LocalPharmacyGateway()
      : new FarmaRedPharmacyAdapter(new FarmaRedApiClient(config.pharmacy.baseUrl, config.pharmacy.timeoutMs));
  const pharmacy: PharmacyGateway = new ResilientPharmacyGateway(provider, breaker);
  const dispatcher = new PharmacyDispatchService(pool, pharmacy, prescriptions, prescriptions);
  const externalAdmin = new FarmaRedAdminClient(config.pharmacy.baseUrl);

  // Observer
  const email = new SimulatedEmailChannel();
  const activity = new ActivityLogObserver(config.activityLogPath);
  const bus = new EventBus();
  bus.subscribe(new AuditObserver(audit));
  bus.subscribe(new NotificationObserver([new ConsoleNotificationChannel(), email]));
  bus.subscribe(activity);
  bus.subscribe(new PharmacyDispatchObserver(dispatcher));

  // Real service + Proxy
  const careValidator = new CareCommandValidator();
  const realCare = new ClinicalCareService(txRunner, appointments, prescriptions, medicines, medicines, bus, careValidator);
  const care: CareOperations = new ClinicalCareServiceProxy(realCare, users, audit);

  const checker = new ConsistencyChecker(pool);

  return {
    users,
    audit,
    breaker,
    dispatcher,
    externalAdmin,
    email,
    activity,
    bus,
    care,
    careValidator,
    checker,
    patientService: new PatientService(pool, patients, patients, new PatientValidator()),
    appointmentService: new AppointmentService(pool, appointments, patients, doctors, new AppointmentValidator()),
    catalogService: new CatalogService(pool, doctors, medicines, prescriptions),
    demo: new DemoScenarioService(pool, txRunner, care, appointments, medicines, checker),
    providerName: provider.providerName,
  };
}
