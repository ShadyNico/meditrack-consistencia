-- =====================================================================
--  MediTrack — demonstration data (names and diagnoses are sample data in Spanish)
--  Appointment dates are computed from CURRENT_DATE so that there are
--  always future appointments waiting to be attended.
-- =====================================================================

INSERT INTO departments (name) VALUES
  ('Medicina General'),
  ('Cardiología'),
  ('Pediatría'),
  ('Endocrinología');

INSERT INTO doctors (full_name, specialization, email, department_id, years_experience) VALUES
  ('Dra. Shadya Reyes',     'Medicina General', 'sreyes@meditrack.local',   1, 8),
  ('Dr. Andrés Méndez',     'Cardiología',      'amendez@meditrack.local',  2, 15),
  ('Dra. Lucía Paredes',    'Pediatría',        'lparedes@meditrack.local', 3, 6),
  ('Dr. Mateo Villacís',    'Endocrinología',   'mvillacis@meditrack.local',4, 11),
  ('Dra. Gabriela Toapanta','Medicina General', 'gtoapanta@meditrack.local',1, 3);

INSERT INTO patients (full_name, date_of_birth, gender, email, blood_group) VALUES
  ('María Fernanda López',   '1990-04-12', 'F', 'mlopez@correo.local',    'O+'),
  ('Carlos Andrade Ruiz',    '1985-09-30', 'M', 'candrade@correo.local',  'A+'),
  ('Valentina Cedeño',       '2015-01-22', 'F', 'vcedeno@correo.local',   'B+'),
  ('José Luis Mera',         '1972-11-05', 'M', 'jmera@correo.local',     'O-'),
  ('Ana Belén Zambrano',     '1998-06-18', 'F', 'azambrano@correo.local', 'AB+'),
  ('Pedro Intriago',         '1960-02-14', 'M', 'pintriago@correo.local', 'A-'),
  ('Camila Vera Molina',     '2003-08-09', 'F', 'cvera@correo.local',     'O+'),
  ('Luis Alberto Chávez',    '1979-12-01', 'M', 'lchavez@correo.local',   'B-');

INSERT INTO medicines (name, unit_price, stock_quantity) VALUES
  ('Paracetamol 500 mg',        0.15, 500),
  ('Ibuprofeno 400 mg',         0.25, 300),
  ('Amoxicilina 500 mg',        0.60, 120),
  ('Losartán 50 mg',            0.40,  80),
  ('Metformina 850 mg',         0.30, 150),
  ('Salbutamol inhalador',      4.50,  25),
  ('Insulina glargina 100 UI',  18.75,  1),   -- last unit: concurrency scenario
  ('Omeprazol 20 mg',           0.35, 200);

-- Past appointments (with their prescription) and pending future ones
INSERT INTO appointments (patient_id, doctor_id, appointment_date, appointment_time, reason, status, completed_at) VALUES
  (1, 1, CURRENT_DATE - 10, '09:00', 'Control general',         'completed', (CURRENT_DATE - 10) + TIME '09:30'),
  (2, 2, CURRENT_DATE - 7,  '10:30', 'Hipertensión arterial',   'completed', (CURRENT_DATE - 7)  + TIME '11:00');

INSERT INTO appointments (patient_id, doctor_id, appointment_date, appointment_time, reason) VALUES
  (1, 1, CURRENT_DATE + 1, '08:00', 'Dolor de cabeza persistente'),
  (3, 3, CURRENT_DATE + 1, '09:00', 'Fiebre y tos'),
  (4, 4, CURRENT_DATE + 1, '10:00', 'Control de diabetes'),
  (5, 1, CURRENT_DATE + 2, '08:30', 'Infección respiratoria'),
  (6, 2, CURRENT_DATE + 2, '11:00', 'Chequeo cardiológico'),
  (7, 5, CURRENT_DATE + 3, '14:00', 'Gastritis'),
  (8, 4, CURRENT_DATE + 3, '15:30', 'Control de glucosa'),
  (2, 1, CURRENT_DATE + 4, '09:30', 'Dolor muscular');

INSERT INTO prescriptions (appointment_id, diagnosis, notes, created_by, dispatch_status, dispatch_reference, created_at) VALUES
  (1, 'Cefalea tensional',      'Reposo e hidratación', 'dra.reyes', 'ENVIADA', 'FR-SEED-0001', (CURRENT_DATE - 10) + TIME '09:30'),
  (2, 'Hipertensión grado 1',   'Control en 30 días',   'dr.mendez', 'ENVIADA', 'FR-SEED-0002', (CURRENT_DATE - 7)  + TIME '11:00');

INSERT INTO prescription_medicines (prescription_id, medicine_id, dosage, frequency_per_day, duration_days, quantity) VALUES
  (1, 1, '500 mg', 3, 5,  15),
  (2, 4, '50 mg',  1, 30, 30);

INSERT INTO app_users (username, full_name, role, doctor_id) VALUES
  ('dra.reyes', 'Dra. Shadya Reyes',  'DOCTOR',        1),
  ('dr.mendez', 'Dr. Andrés Méndez',  'DOCTOR',        2),
  ('recepcion', 'Recepción Central',  'RECEPCIONISTA', NULL),
  ('admin',     'Administrador',      'ADMIN',         NULL);
