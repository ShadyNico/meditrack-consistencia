--
-- PostgreSQL database dump
--

\restrict UQYU4DX0fJwZbubBde5Z7JoApghDEIYrXUEODjoDeGVYMzh6UWmmpKpMUDg05y4

-- Dumped from database version 17.12
-- Dumped by pg_dump version 17.12

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: app_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_users (
    username character varying(50) NOT NULL,
    full_name character varying(150) NOT NULL,
    role character varying(20) NOT NULL,
    doctor_id integer,
    is_active boolean DEFAULT true NOT NULL,
    CONSTRAINT chk_user_role CHECK (((role)::text = ANY ((ARRAY['DOCTOR'::character varying, 'RECEPCIONISTA'::character varying, 'ADMIN'::character varying])::text[])))
);


--
-- Name: appointments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.appointments (
    appointment_id integer NOT NULL,
    patient_id integer NOT NULL,
    doctor_id integer NOT NULL,
    appointment_date date NOT NULL,
    appointment_time time without time zone NOT NULL,
    reason character varying(255),
    status character varying(20) DEFAULT 'scheduled'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT chk_appointment_status CHECK (((status)::text = ANY ((ARRAY['scheduled'::character varying, 'completed'::character varying, 'cancelled'::character varying])::text[]))),
    CONSTRAINT chk_completed_at CHECK ((((status)::text = 'completed'::text) = (completed_at IS NOT NULL)))
);


--
-- Name: appointments_appointment_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.appointments_appointment_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: appointments_appointment_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.appointments_appointment_id_seq OWNED BY public.appointments.appointment_id;


--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    audit_id bigint NOT NULL,
    event_type character varying(60) NOT NULL,
    username character varying(50),
    entity character varying(40),
    entity_id integer,
    outcome character varying(20) NOT NULL,
    detail jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_log_audit_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_log_audit_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_log_audit_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_log_audit_id_seq OWNED BY public.audit_log.audit_id;


--
-- Name: departments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.departments (
    department_id integer NOT NULL,
    name character varying(100) NOT NULL
);


--
-- Name: departments_department_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.departments_department_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: departments_department_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.departments_department_id_seq OWNED BY public.departments.department_id;


--
-- Name: doctors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.doctors (
    doctor_id integer NOT NULL,
    full_name character varying(150) NOT NULL,
    specialization character varying(100) NOT NULL,
    email character varying(150),
    department_id integer NOT NULL,
    years_experience integer DEFAULT 0,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_doctor_experience CHECK ((years_experience >= 0))
);


--
-- Name: doctors_doctor_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.doctors_doctor_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: doctors_doctor_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.doctors_doctor_id_seq OWNED BY public.doctors.doctor_id;


--
-- Name: medicines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.medicines (
    medicine_id integer NOT NULL,
    name character varying(120) NOT NULL,
    unit_price numeric(10,2) DEFAULT 0 NOT NULL,
    stock_quantity integer DEFAULT 0 NOT NULL,
    is_discontinued boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_medicine_price CHECK ((unit_price >= (0)::numeric)),
    CONSTRAINT chk_stock_non_negative CHECK ((stock_quantity >= 0))
);


--
-- Name: medicines_medicine_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.medicines_medicine_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: medicines_medicine_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.medicines_medicine_id_seq OWNED BY public.medicines.medicine_id;


--
-- Name: patients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.patients (
    patient_id integer NOT NULL,
    full_name character varying(150) NOT NULL,
    date_of_birth date NOT NULL,
    gender character varying(1),
    email character varying(150),
    blood_group character varying(3),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    CONSTRAINT chk_patient_blood CHECK (((blood_group)::text = ANY ((ARRAY['A+'::character varying, 'A-'::character varying, 'B+'::character varying, 'B-'::character varying, 'AB+'::character varying, 'AB-'::character varying, 'O+'::character varying, 'O-'::character varying])::text[]))),
    CONSTRAINT chk_patient_gender CHECK (((gender)::text = ANY ((ARRAY['M'::character varying, 'F'::character varying, 'O'::character varying])::text[]))),
    CONSTRAINT chk_patient_name CHECK ((length(btrim((full_name)::text)) > 0))
);


--
-- Name: patients_patient_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.patients_patient_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: patients_patient_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.patients_patient_id_seq OWNED BY public.patients.patient_id;


--
-- Name: prescription_medicines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.prescription_medicines (
    id integer NOT NULL,
    prescription_id integer NOT NULL,
    medicine_id integer NOT NULL,
    dosage character varying(60) NOT NULL,
    frequency_per_day integer NOT NULL,
    duration_days integer NOT NULL,
    quantity integer NOT NULL,
    CONSTRAINT chk_duration CHECK ((duration_days > 0)),
    CONSTRAINT chk_frequency CHECK ((frequency_per_day > 0)),
    CONSTRAINT chk_quantity_positive CHECK ((quantity > 0))
);


--
-- Name: prescription_medicines_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.prescription_medicines_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: prescription_medicines_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.prescription_medicines_id_seq OWNED BY public.prescription_medicines.id;


--
-- Name: prescriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.prescriptions (
    prescription_id integer NOT NULL,
    appointment_id integer NOT NULL,
    diagnosis character varying(255) NOT NULL,
    notes text,
    created_by character varying(50) NOT NULL,
    dispatch_status character varying(20) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    dispatch_reference character varying(80),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_dispatch_status CHECK (((dispatch_status)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'ENVIADA'::character varying])::text[])))
);


--
-- Name: prescriptions_prescription_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.prescriptions_prescription_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: prescriptions_prescription_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.prescriptions_prescription_id_seq OWNED BY public.prescriptions.prescription_id;


--
-- Name: appointments appointment_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments ALTER COLUMN appointment_id SET DEFAULT nextval('public.appointments_appointment_id_seq'::regclass);


--
-- Name: audit_log audit_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log ALTER COLUMN audit_id SET DEFAULT nextval('public.audit_log_audit_id_seq'::regclass);


--
-- Name: departments department_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments ALTER COLUMN department_id SET DEFAULT nextval('public.departments_department_id_seq'::regclass);


--
-- Name: doctors doctor_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.doctors ALTER COLUMN doctor_id SET DEFAULT nextval('public.doctors_doctor_id_seq'::regclass);


--
-- Name: medicines medicine_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.medicines ALTER COLUMN medicine_id SET DEFAULT nextval('public.medicines_medicine_id_seq'::regclass);


--
-- Name: patients patient_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patients ALTER COLUMN patient_id SET DEFAULT nextval('public.patients_patient_id_seq'::regclass);


--
-- Name: prescription_medicines id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prescription_medicines ALTER COLUMN id SET DEFAULT nextval('public.prescription_medicines_id_seq'::regclass);


--
-- Name: prescriptions prescription_id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prescriptions ALTER COLUMN prescription_id SET DEFAULT nextval('public.prescriptions_prescription_id_seq'::regclass);


--
-- Data for Name: app_users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.app_users (username, full_name, role, doctor_id, is_active) FROM stdin;
dra.reyes	Dra. Shadya Reyes	DOCTOR	1	t
dr.mendez	Dr. Andrés Méndez	DOCTOR	2	t
recepcion	Recepción Central	RECEPCIONISTA	\N	t
admin	Administrador	ADMIN	\N	t
\.


--
-- Data for Name: appointments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.appointments (appointment_id, patient_id, doctor_id, appointment_date, appointment_time, reason, status, created_at, completed_at) FROM stdin;
1	1	1	2026-11-08	09:00:00	Control general	completed	2026-11-18 10:09:06.733412-05	2026-11-08 09:30:00-05
2	2	2	2026-11-11	10:30:00	Hipertensión arterial	completed	2026-11-18 10:09:06.733412-05	2026-11-11 11:00:00-05
3	1	1	2026-11-19	08:00:00	Dolor de cabeza persistente	scheduled	2026-11-18 10:09:06.74273-05	\N
4	3	3	2026-11-19	09:00:00	Fiebre y tos	scheduled	2026-11-18 10:09:06.74273-05	\N
5	4	4	2026-11-19	10:00:00	Control de diabetes	scheduled	2026-11-18 10:09:06.74273-05	\N
9	8	4	2026-11-21	15:30:00	Control de glucosa	scheduled	2026-11-18 10:09:06.74273-05	\N
11	5	1	2027-08-28	11:00:00	Demo: operación normal	completed	2026-11-18 10:09:22.231479-05	2026-11-18 10:09:22.285916-05
12	7	5	2027-08-12	09:30:00	Demo: atomicidad	scheduled	2026-11-18 10:09:22.387912-05	\N
15	4	4	2027-04-18	07:30:00	Demo: consistencia	scheduled	2026-11-18 10:09:22.451502-05	\N
16	6	2	2027-02-13	11:30:00	Demo: aislamiento (misma cita)	completed	2026-11-18 10:09:22.480464-05	2026-11-18 10:09:22.4891-05
17	4	4	2028-03-17	14:00:00	Demo: aislamiento (última unidad) A	scheduled	2026-11-18 10:09:24.056795-05	\N
18	8	4	2027-07-29	17:00:00	Demo: aislamiento (última unidad) B	completed	2026-11-18 10:09:24.063405-05	2026-11-18 10:09:24.073788-05
19	6	2	2029-09-28	16:00:00	Prueba concurrente (misma cita)	completed	2026-11-18 10:09:30.996407-05	2026-11-18 10:09:31.020747-05
21	8	4	2029-05-10	12:00:00	Prueba concurrente (última unidad) B	scheduled	2026-11-18 10:09:33.106373-05	\N
20	4	4	2030-05-27	10:30:00	Prueba concurrente (última unidad) A	completed	2026-11-18 10:09:33.094475-05	2026-11-18 10:09:33.120027-05
22	2	1	2027-03-10	09:30:00	Prueba circuito	completed	2026-11-18 10:10:46.914761-05	2026-11-18 10:10:46.952283-05
23	7	5	2028-05-25	12:00:00	Demo: atomicidad	scheduled	2026-11-18 10:11:17.479367-05	\N
24	9	1	2026-12-15	10:00:00	Dolor de garganta y fiebre	completed	2026-11-18 10:25:46.959257-05	2026-11-18 10:25:49.062466-05
26	5	1	2027-07-22	12:30:00	Demo: operación normal	completed	2026-11-18 10:25:54.724391-05	2026-11-18 10:25:54.730674-05
27	7	5	2028-02-24	07:30:00	Demo: atomicidad	scheduled	2026-11-18 10:25:55.417702-05	\N
30	4	4	2027-08-16	07:00:00	Demo: consistencia	scheduled	2026-11-18 10:25:56.16359-05	\N
31	6	2	2027-06-14	15:30:00	Demo: aislamiento (misma cita)	completed	2026-11-18 10:25:56.896064-05	2026-11-18 10:25:56.900779-05
33	8	4	2028-07-08	15:30:00	Demo: aislamiento (última unidad) B	scheduled	2026-11-18 10:25:59.615633-05	\N
32	4	4	2028-07-03	15:00:00	Demo: aislamiento (última unidad) A	completed	2026-11-18 10:25:59.61209-05	2026-11-18 10:25:59.62496-05
7	6	2	2026-11-20	11:00:00	Chequeo cardiológico	completed	2026-11-18 10:09:06.74273-05	2026-11-18 10:26:27.291737-05
8	7	5	2026-11-21	14:00:00	Gastritis	completed	2026-11-18 10:09:06.74273-05	2026-11-18 10:27:44.047966-05
34	5	1	2028-05-19	18:30:00	Demo: operación normal	completed	2026-11-18 10:28:53.656594-05	2026-11-18 10:28:53.676863-05
35	7	5	2027-05-12	17:30:00	Demo: atomicidad	scheduled	2026-11-18 10:28:53.728969-05	\N
38	4	4	2027-04-21	14:30:00	Demo: consistencia	scheduled	2026-11-18 10:28:53.764831-05	\N
39	6	2	2027-07-01	08:30:00	Demo: aislamiento (misma cita)	completed	2026-11-18 10:28:53.783977-05	2026-11-18 10:28:53.78894-05
40	4	4	2028-03-08	10:30:00	Demo: aislamiento (última unidad) A	scheduled	2026-11-18 10:28:55.331781-05	\N
41	8	4	2028-05-10	12:00:00	Demo: aislamiento (última unidad) B	completed	2026-11-18 10:28:55.33484-05	2026-11-18 10:28:55.340937-05
42	6	2	2029-10-29	14:00:00	Prueba concurrente (misma cita)	completed	2026-11-18 10:28:57.026476-05	2026-11-18 10:28:57.036084-05
44	8	4	2029-10-15	17:00:00	Prueba concurrente (última unidad) B	scheduled	2026-11-18 10:28:59.112124-05	\N
43	4	4	2029-03-09	10:00:00	Prueba concurrente (última unidad) A	completed	2026-11-18 10:28:59.098589-05	2026-11-18 10:28:59.136839-05
10	2	1	2026-11-22	09:30:00	Dolor muscular	completed	2026-11-18 10:09:06.74273-05	2026-11-18 10:30:10.332201-05
45	5	1	2027-05-23	10:30:00	Demo: operación normal	completed	2026-11-18 10:38:30.414177-05	2026-11-18 10:38:30.446696-05
46	7	5	2028-04-21	10:30:00	Demo: atomicidad	scheduled	2026-11-18 10:38:30.521156-05	\N
49	4	4	2027-11-26	09:00:00	Demo: consistencia	scheduled	2026-11-18 10:38:30.570122-05	\N
50	6	2	2028-05-27	10:00:00	Demo: aislamiento (misma cita)	completed	2026-11-18 10:38:30.595598-05	2026-11-18 10:38:30.602772-05
51	4	4	2027-06-21	18:30:00	Demo: aislamiento (última unidad) A	scheduled	2026-11-18 10:38:32.137447-05	\N
52	8	4	2027-09-26	16:30:00	Demo: aislamiento (última unidad) B	completed	2026-11-18 10:38:32.139917-05	2026-11-18 10:38:32.144828-05
53	1	1	2026-12-16	10:00:00	Dolor de garganta y fiebre	completed	2026-11-21 08:53:44.188107-05	2026-11-21 08:53:46.134947-05
54	5	1	2027-08-25	16:00:00	Demo: operación normal	completed	2026-11-21 08:54:12.791111-05	2026-11-21 08:54:12.815325-05
55	7	5	2028-01-31	16:00:00	Demo: atomicidad	scheduled	2026-11-21 08:54:12.878244-05	\N
58	4	4	2028-03-28	15:00:00	Demo: consistencia	scheduled	2026-11-21 08:54:12.925001-05	\N
59	6	2	2028-01-12	07:30:00	Demo: aislamiento (misma cita)	completed	2026-11-21 08:54:12.949713-05	2026-11-21 08:54:12.956616-05
60	4	4	2027-07-29	15:00:00	Demo: aislamiento (última unidad) A	scheduled	2026-11-21 08:54:14.49794-05	\N
61	8	4	2027-01-18	13:30:00	Demo: aislamiento (última unidad) B	completed	2026-11-21 08:54:14.50372-05	2026-11-21 08:54:14.510934-05
62	6	2	2029-01-22	14:30:00	Prueba concurrente (misma cita)	completed	2026-11-21 08:54:16.262434-05	2026-11-21 08:54:16.276565-05
64	8	4	2029-11-18	18:00:00	Prueba concurrente (última unidad) B	scheduled	2026-11-21 08:54:18.32418-05	\N
63	4	4	2029-10-03	12:00:00	Prueba concurrente (última unidad) A	completed	2026-11-21 08:54:18.316136-05	2026-11-21 08:54:18.333739-05
6	5	1	2026-11-20	08:30:00	Infección respiratoria	completed	2026-11-18 10:09:06.74273-05	2026-11-21 08:55:32.181236-05
\.


--
-- Data for Name: audit_log; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.audit_log (audit_id, event_type, username, entity, entity_id, outcome, detail, created_at) FROM stdin;
1	ATENCION_SOLICITADA	dra.reyes	appointment	11	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:09:22.280055-05
2	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	3	OK	{"items": 2, "patient": "Ana Belén Zambrano", "appointmentId": 11}	2026-11-18 10:09:22.305937-05
3	ATENCION_COMPLETADA	dra.reyes	prescription	3	OK	{"durationMs": 74, "appointmentId": 11}	2026-11-18 10:09:22.347483-05
4	ACCESO_DENEGADO	recepcion	appointment	3	DENEGADO	{"reason": "Rol RECEPCIONISTA sin permiso", "channel": "web"}	2026-11-18 10:09:22.366804-05
5	ACCESO_DENEGADO	intruso	appointment	3	DENEGADO	{"reason": "Usuario inexistente o inactivo", "channel": "web"}	2026-11-18 10:09:22.378029-05
6	ATENCION_SOLICITADA	dra.reyes	appointment	12	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": true}	2026-11-18 10:09:22.395887-05
7	ATENCION_FALLIDA	dra.reyes	appointment	12	FALLIDO	{"code": "SIMULATED_FAILURE", "error": "ERROR SIMULADO a mitad de la transacción (demostración de atomicidad)", "durationMs": 14}	2026-11-18 10:09:22.408433-05
8	ATENCION_SOLICITADA	dra.reyes	appointment	15	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:09:22.455928-05
9	ATENCION_FALLIDA	dra.reyes	appointment	15	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Amoxicilina 500 mg\\": solicitado 9999, disponible 120", "durationMs": 9}	2026-11-18 10:09:22.463296-05
10	ATENCION_SOLICITADA	dra.reyes	appointment	1	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:09:22.465743-05
11	ATENCION_FALLIDA	dra.reyes	appointment	1	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #1 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 6}	2026-11-18 10:09:22.470589-05
12	ATENCION_SOLICITADA	dra.reyes	appointment	16	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:09:22.487438-05
13	ATENCION_SOLICITADA	dr.mendez	appointment	16	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:09:22.487831-05
14	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	10	OK	{"items": 1, "patient": "Pedro Intriago", "appointmentId": 16}	2026-11-18 10:09:24.003003-05
15	ATENCION_FALLIDA	dr.mendez	appointment	16	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #16 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 1519}	2026-11-18 10:09:24.005959-05
16	ATENCION_COMPLETADA	dra.reyes	prescription	10	OK	{"durationMs": 1554, "appointmentId": 16}	2026-11-18 10:09:24.039523-05
17	ATENCION_SOLICITADA	dr.mendez	appointment	18	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:09:24.071492-05
18	ATENCION_SOLICITADA	dra.reyes	appointment	17	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:09:24.074708-05
19	PRESCRIPCION_REGISTRADA	dr.mendez	prescription	11	OK	{"items": 1, "patient": "Luis Alberto Chávez", "appointmentId": 18}	2026-11-18 10:09:25.591859-05
20	ATENCION_FALLIDA	dra.reyes	appointment	17	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Insulina glargina 100 UI\\": solicitado 1, disponible 0", "durationMs": 1525}	2026-11-18 10:09:25.594555-05
21	ATENCION_COMPLETADA	dr.mendez	prescription	11	OK	{"durationMs": 1534, "appointmentId": 18}	2026-11-18 10:09:25.60371-05
22	ATENCION_SOLICITADA	dra.reyes	appointment	19	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:09:31.014677-05
23	ATENCION_SOLICITADA	dr.mendez	appointment	19	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:09:31.019085-05
24	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	13	OK	{"items": 1, "patient": "Pedro Intriago", "appointmentId": 19}	2026-11-18 10:09:33.04193-05
25	ATENCION_FALLIDA	dr.mendez	appointment	19	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #19 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 2027}	2026-11-18 10:09:33.044213-05
26	ATENCION_COMPLETADA	dra.reyes	prescription	13	OK	{"durationMs": 2049, "appointmentId": 19}	2026-11-18 10:09:33.061537-05
27	ATENCION_SOLICITADA	dra.reyes	appointment	20	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:09:33.117715-05
28	ATENCION_SOLICITADA	dr.mendez	appointment	21	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:09:33.118272-05
29	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	14	OK	{"items": 1, "patient": "José Luis Mera", "appointmentId": 20}	2026-11-18 10:09:35.139167-05
30	ATENCION_FALLIDA	dr.mendez	appointment	21	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Insulina glargina 100 UI\\": solicitado 1, disponible 0", "durationMs": 2025}	2026-11-18 10:09:35.14192-05
31	ATENCION_COMPLETADA	dra.reyes	prescription	14	OK	{"durationMs": 2037, "appointmentId": 20}	2026-11-18 10:09:35.152556-05
32	ATENCION_SOLICITADA	dra.reyes	appointment	22	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:10:46.948126-05
33	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	16	OK	{"items": 1, "patient": "Carlos Andrade Ruiz", "appointmentId": 22}	2026-11-18 10:10:46.969558-05
34	ATENCION_COMPLETADA	dra.reyes	prescription	16	OK	{"durationMs": 52, "appointmentId": 22}	2026-11-18 10:10:46.994204-05
35	ATENCION_SOLICITADA	dra.reyes	appointment	23	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": true}	2026-11-18 10:11:17.501898-05
36	ATENCION_FALLIDA	dra.reyes	appointment	23	FALLIDO	{"code": "SIMULATED_FAILURE", "error": "ERROR SIMULADO a mitad de la transacción (demostración de atomicidad)", "durationMs": 19}	2026-11-18 10:11:17.515458-05
37	ATENCION_SOLICITADA	dra.reyes	appointment	24	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:25:49.058251-05
38	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	18	OK	{"items": 2, "patient": "Rosa Elena Quiñónez", "appointmentId": 24}	2026-11-18 10:25:49.074353-05
39	ATENCION_COMPLETADA	dra.reyes	prescription	18	OK	{"durationMs": 37, "appointmentId": 24}	2026-11-18 10:25:49.09087-05
40	ATENCION_SOLICITADA	dra.reyes	appointment	4	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": true}	2026-11-18 10:25:50.569304-05
41	ATENCION_FALLIDA	dra.reyes	appointment	4	FALLIDO	{"code": "SIMULATED_FAILURE", "error": "ERROR SIMULADO a mitad de la transacción (demostración de atomicidad)", "durationMs": 23}	2026-11-18 10:25:50.591154-05
42	ACCESO_DENEGADO	recepcion	appointment	5	DENEGADO	{"reason": "Rol RECEPCIONISTA sin permiso", "channel": "web"}	2026-11-18 10:25:50.863737-05
44	ATENCION_SOLICITADA	dra.reyes	appointment	26	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:25:54.729377-05
45	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	20	OK	{"items": 2, "patient": "Ana Belén Zambrano", "appointmentId": 26}	2026-11-18 10:25:54.737429-05
47	ATENCION_SOLICITADA	dra.reyes	appointment	27	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": true}	2026-11-18 10:25:55.436939-05
48	ATENCION_FALLIDA	dra.reyes	appointment	27	FALLIDO	{"code": "SIMULATED_FAILURE", "error": "ERROR SIMULADO a mitad de la transacción (demostración de atomicidad)", "durationMs": 6}	2026-11-18 10:25:55.442846-05
53	ATENCION_SOLICITADA	dra.reyes	appointment	31	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:25:56.899756-05
55	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	27	OK	{"items": 1, "patient": "Pedro Intriago", "appointmentId": 31}	2026-11-18 10:25:58.909686-05
43	ACCESO_DENEGADO	intruso	appointment	5	DENEGADO	{"reason": "Usuario inexistente o inactivo", "channel": "web"}	2026-11-18 10:25:51.052277-05
46	ATENCION_COMPLETADA	dra.reyes	prescription	20	OK	{"durationMs": 17, "appointmentId": 26}	2026-11-18 10:25:54.746357-05
49	ATENCION_SOLICITADA	dra.reyes	appointment	30	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:25:56.166959-05
50	ATENCION_FALLIDA	dra.reyes	appointment	30	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Amoxicilina 500 mg\\": solicitado 9999, disponible 99", "durationMs": 7}	2026-11-18 10:25:56.172263-05
51	ATENCION_SOLICITADA	dra.reyes	appointment	1	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:25:56.174271-05
52	ATENCION_FALLIDA	dra.reyes	appointment	1	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #1 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 4}	2026-11-18 10:25:56.177613-05
54	ATENCION_SOLICITADA	dr.mendez	appointment	31	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:25:56.899959-05
56	ATENCION_FALLIDA	dr.mendez	appointment	31	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #31 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 2012}	2026-11-18 10:25:58.911459-05
57	ATENCION_COMPLETADA	dra.reyes	prescription	27	OK	{"durationMs": 2028, "appointmentId": 31}	2026-11-18 10:25:58.927981-05
58	ATENCION_SOLICITADA	dra.reyes	appointment	32	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:25:59.62308-05
59	ATENCION_SOLICITADA	dr.mendez	appointment	33	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:25:59.625614-05
60	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	28	OK	{"items": 1, "patient": "José Luis Mera", "appointmentId": 32}	2026-11-18 10:26:01.637778-05
61	ATENCION_FALLIDA	dr.mendez	appointment	33	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Insulina glargina 100 UI\\": solicitado 1, disponible 0", "durationMs": 2016}	2026-11-18 10:26:01.639135-05
62	ATENCION_COMPLETADA	dra.reyes	prescription	28	OK	{"durationMs": 2023, "appointmentId": 32}	2026-11-18 10:26:01.644773-05
63	ATENCION_SOLICITADA	dra.reyes	appointment	7	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 6000, "simulateFailure": false}	2026-11-18 10:26:27.288825-05
64	ATENCION_SOLICITADA	dr.mendez	appointment	7	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 6000, "simulateFailure": false}	2026-11-18 10:26:27.29848-05
65	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	30	OK	{"items": 1, "patient": "Pedro Intriago", "appointmentId": 7}	2026-11-18 10:26:33.308817-05
66	ATENCION_FALLIDA	dr.mendez	appointment	7	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #7 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 6013}	2026-11-18 10:26:33.31031-05
67	ATENCION_COMPLETADA	dra.reyes	prescription	30	OK	{"durationMs": 6046, "appointmentId": 7}	2026-11-18 10:26:33.333664-05
68	ATENCION_SOLICITADA	dra.reyes	appointment	8	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 6000, "simulateFailure": false}	2026-11-18 10:27:44.045335-05
69	ATENCION_SOLICITADA	dr.mendez	appointment	8	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 6000, "simulateFailure": false}	2026-11-18 10:27:44.052793-05
70	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	31	OK	{"items": 1, "patient": "Camila Vera Molina", "appointmentId": 8}	2026-11-18 10:27:50.059004-05
71	ATENCION_FALLIDA	dr.mendez	appointment	8	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #8 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 6008}	2026-11-18 10:27:50.060214-05
72	ATENCION_COMPLETADA	dra.reyes	prescription	31	OK	{"durationMs": 6040, "appointmentId": 8}	2026-11-18 10:27:50.083292-05
73	ATENCION_SOLICITADA	dra.reyes	appointment	34	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:28:53.674333-05
74	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	32	OK	{"items": 2, "patient": "Ana Belén Zambrano", "appointmentId": 34}	2026-11-18 10:28:53.685315-05
75	ATENCION_COMPLETADA	dra.reyes	prescription	32	OK	{"durationMs": 34, "appointmentId": 34}	2026-11-18 10:28:53.704971-05
76	ACCESO_DENEGADO	recepcion	appointment	3	DENEGADO	{"reason": "Rol RECEPCIONISTA sin permiso", "channel": "web"}	2026-11-18 10:28:53.718024-05
77	ACCESO_DENEGADO	intruso	appointment	3	DENEGADO	{"reason": "Usuario inexistente o inactivo", "channel": "web"}	2026-11-18 10:28:53.724329-05
78	ATENCION_SOLICITADA	dra.reyes	appointment	35	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": true}	2026-11-18 10:28:53.73462-05
79	ATENCION_FALLIDA	dra.reyes	appointment	35	FALLIDO	{"code": "SIMULATED_FAILURE", "error": "ERROR SIMULADO a mitad de la transacción (demostración de atomicidad)", "durationMs": 8}	2026-11-18 10:28:53.741873-05
80	ATENCION_SOLICITADA	dra.reyes	appointment	38	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:28:53.767489-05
81	ATENCION_FALLIDA	dra.reyes	appointment	38	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Amoxicilina 500 mg\\": solicitado 9999, disponible 99", "durationMs": 7}	2026-11-18 10:28:53.773426-05
82	ATENCION_SOLICITADA	dra.reyes	appointment	1	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:28:53.775067-05
83	ATENCION_FALLIDA	dra.reyes	appointment	1	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #1 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 3}	2026-11-18 10:28:53.777707-05
84	ATENCION_SOLICITADA	dra.reyes	appointment	39	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:28:53.787809-05
85	ATENCION_SOLICITADA	dr.mendez	appointment	39	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:28:53.787968-05
86	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	39	OK	{"items": 1, "patient": "Pedro Intriago", "appointmentId": 39}	2026-11-18 10:28:55.298294-05
87	ATENCION_FALLIDA	dr.mendez	appointment	39	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #39 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 1513}	2026-11-18 10:28:55.300756-05
88	ATENCION_COMPLETADA	dra.reyes	prescription	39	OK	{"durationMs": 1533, "appointmentId": 39}	2026-11-18 10:28:55.320913-05
93	ATENCION_COMPLETADA	dr.mendez	prescription	40	OK	{"durationMs": 1514, "appointmentId": 41}	2026-11-18 10:28:56.852834-05
89	ATENCION_SOLICITADA	dr.mendez	appointment	41	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:28:55.339387-05
91	PRESCRIPCION_REGISTRADA	dr.mendez	prescription	40	OK	{"items": 1, "patient": "Luis Alberto Chávez", "appointmentId": 41}	2026-11-18 10:28:56.848858-05
98	ATENCION_COMPLETADA	dra.reyes	prescription	42	OK	{"durationMs": 2027, "appointmentId": 42}	2026-11-18 10:28:59.060122-05
99	ATENCION_SOLICITADA	dra.reyes	appointment	43	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:28:59.134687-05
101	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	43	OK	{"items": 1, "patient": "José Luis Mera", "appointmentId": 43}	2026-11-18 10:29:01.149132-05
90	ATENCION_SOLICITADA	dra.reyes	appointment	40	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:28:55.340743-05
92	ATENCION_FALLIDA	dra.reyes	appointment	40	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Insulina glargina 100 UI\\": solicitado 1, disponible 0", "durationMs": 1511}	2026-11-18 10:28:56.849929-05
95	ATENCION_SOLICITADA	dr.mendez	appointment	42	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:28:57.037351-05
97	ATENCION_FALLIDA	dr.mendez	appointment	42	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #42 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 2013}	2026-11-18 10:28:59.049814-05
100	ATENCION_SOLICITADA	dr.mendez	appointment	44	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:28:59.137564-05
102	ATENCION_FALLIDA	dr.mendez	appointment	44	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Insulina glargina 100 UI\\": solicitado 1, disponible 0", "durationMs": 2019}	2026-11-18 10:29:01.150337-05
103	ATENCION_COMPLETADA	dra.reyes	prescription	43	OK	{"durationMs": 2024, "appointmentId": 43}	2026-11-18 10:29:01.154246-05
94	ATENCION_SOLICITADA	dra.reyes	appointment	42	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-18 10:28:57.034298-05
96	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	42	OK	{"items": 1, "patient": "Pedro Intriago", "appointmentId": 42}	2026-11-18 10:28:59.047873-05
104	ATENCION_SOLICITADA	dra.reyes	appointment	10	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:30:10.330461-05
105	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	45	OK	{"items": 1, "patient": "Carlos Andrade Ruiz", "appointmentId": 10}	2026-11-18 10:30:10.342109-05
106	ATENCION_COMPLETADA	dra.reyes	prescription	45	OK	{"durationMs": 38, "appointmentId": 10}	2026-11-18 10:30:10.3564-05
107	ATENCION_SOLICITADA	dra.reyes	appointment	45	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:38:30.441691-05
108	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	46	OK	{"items": 2, "patient": "Ana Belén Zambrano", "appointmentId": 45}	2026-11-18 10:38:30.468679-05
109	ATENCION_COMPLETADA	dra.reyes	prescription	46	OK	{"durationMs": 61, "appointmentId": 45}	2026-11-18 10:38:30.496364-05
110	ACCESO_DENEGADO	recepcion	appointment	3	DENEGADO	{"reason": "Rol RECEPCIONISTA sin permiso", "channel": "web"}	2026-11-18 10:38:30.509061-05
111	ACCESO_DENEGADO	intruso	appointment	3	DENEGADO	{"reason": "Usuario inexistente o inactivo", "channel": "web"}	2026-11-18 10:38:30.515093-05
112	ATENCION_SOLICITADA	dra.reyes	appointment	46	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": true}	2026-11-18 10:38:30.527538-05
113	ATENCION_FALLIDA	dra.reyes	appointment	46	FALLIDO	{"code": "SIMULATED_FAILURE", "error": "ERROR SIMULADO a mitad de la transacción (demostración de atomicidad)", "durationMs": 10}	2026-11-18 10:38:30.536975-05
114	ATENCION_SOLICITADA	dra.reyes	appointment	49	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:38:30.573707-05
115	ATENCION_FALLIDA	dra.reyes	appointment	49	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Amoxicilina 500 mg\\": solicitado 9999, disponible 99", "durationMs": 7}	2026-11-18 10:38:30.580064-05
116	ATENCION_SOLICITADA	dra.reyes	appointment	1	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-18 10:38:30.582568-05
117	ATENCION_FALLIDA	dra.reyes	appointment	1	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #1 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 6}	2026-11-18 10:38:30.587533-05
118	ATENCION_SOLICITADA	dra.reyes	appointment	50	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:38:30.601159-05
119	ATENCION_SOLICITADA	dr.mendez	appointment	50	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:38:30.60136-05
120	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	53	OK	{"items": 1, "patient": "Pedro Intriago", "appointmentId": 50}	2026-11-18 10:38:32.113962-05
121	ATENCION_FALLIDA	dr.mendez	appointment	50	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #50 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 1515}	2026-11-18 10:38:32.115681-05
122	ATENCION_COMPLETADA	dra.reyes	prescription	53	OK	{"durationMs": 1529, "appointmentId": 50}	2026-11-18 10:38:32.130061-05
123	ATENCION_SOLICITADA	dr.mendez	appointment	52	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:38:32.143835-05
124	ATENCION_SOLICITADA	dra.reyes	appointment	51	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-18 10:38:32.145211-05
125	PRESCRIPCION_REGISTRADA	dr.mendez	prescription	54	OK	{"items": 1, "patient": "Luis Alberto Chávez", "appointmentId": 52}	2026-11-18 10:38:33.652867-05
126	ATENCION_FALLIDA	dra.reyes	appointment	51	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Insulina glargina 100 UI\\": solicitado 1, disponible 0", "durationMs": 1511}	2026-11-18 10:38:33.654236-05
127	ATENCION_COMPLETADA	dr.mendez	prescription	54	OK	{"durationMs": 1514, "appointmentId": 52}	2026-11-18 10:38:33.65765-05
128	ATENCION_SOLICITADA	dra.reyes	appointment	53	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": false}	2026-11-21 08:53:46.126949-05
129	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	56	OK	{"items": 2, "patient": "María Fernanda López", "appointmentId": 53}	2026-11-21 08:53:46.158479-05
130	ATENCION_COMPLETADA	dra.reyes	prescription	56	OK	{"durationMs": 140, "appointmentId": 53}	2026-11-21 08:53:46.263412-05
131	ATENCION_SOLICITADA	dra.reyes	appointment	54	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": false}	2026-11-21 08:54:12.81305-05
132	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	57	OK	{"items": 2, "patient": "Ana Belén Zambrano", "appointmentId": 54}	2026-11-21 08:54:12.827483-05
133	ATENCION_COMPLETADA	dra.reyes	prescription	57	OK	{"durationMs": 40, "appointmentId": 54}	2026-11-21 08:54:12.850239-05
134	ACCESO_DENEGADO	recepcion	appointment	3	DENEGADO	{"reason": "Rol RECEPCIONISTA sin permiso", "channel": "web"}	2026-11-21 08:54:12.863707-05
135	ACCESO_DENEGADO	intruso	appointment	3	DENEGADO	{"reason": "Usuario inexistente o inactivo", "channel": "web"}	2026-11-21 08:54:12.871982-05
136	ATENCION_SOLICITADA	dra.reyes	appointment	55	AUTORIZADO	{"role": "DOCTOR", "items": 2, "holdMs": 0, "simulateFailure": true}	2026-11-21 08:54:12.884771-05
137	ATENCION_FALLIDA	dra.reyes	appointment	55	FALLIDO	{"code": "SIMULATED_FAILURE", "error": "ERROR SIMULADO a mitad de la transacción (demostración de atomicidad)", "durationMs": 10}	2026-11-21 08:54:12.893743-05
138	ATENCION_SOLICITADA	dra.reyes	appointment	58	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-21 08:54:12.928354-05
139	ATENCION_FALLIDA	dra.reyes	appointment	58	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Amoxicilina 500 mg\\": solicitado 9999, disponible 78", "durationMs": 7}	2026-11-21 08:54:12.934499-05
140	ATENCION_SOLICITADA	dra.reyes	appointment	1	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-21 08:54:12.936955-05
141	ATENCION_FALLIDA	dra.reyes	appointment	1	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #1 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 3}	2026-11-21 08:54:12.940151-05
142	ATENCION_SOLICITADA	dra.reyes	appointment	59	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-21 08:54:12.954844-05
143	ATENCION_SOLICITADA	dr.mendez	appointment	59	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-21 08:54:12.955319-05
145	ATENCION_FALLIDA	dr.mendez	appointment	59	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #59 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 1513}	2026-11-21 08:54:14.467319-05
147	ATENCION_SOLICITADA	dr.mendez	appointment	61	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-21 08:54:14.509524-05
149	PRESCRIPCION_REGISTRADA	dr.mendez	prescription	65	OK	{"items": 1, "patient": "Luis Alberto Chávez", "appointmentId": 61}	2026-11-21 08:54:16.042315-05
156	ATENCION_COMPLETADA	dra.reyes	prescription	67	OK	{"durationMs": 2024, "appointmentId": 62}	2026-11-21 08:54:18.296582-05
157	ATENCION_SOLICITADA	dra.reyes	appointment	63	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-21 08:54:18.33159-05
159	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	68	OK	{"items": 1, "patient": "José Luis Mera", "appointmentId": 63}	2026-11-21 08:54:20.342633-05
144	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	64	OK	{"items": 1, "patient": "Pedro Intriago", "appointmentId": 59}	2026-11-21 08:54:14.465545-05
146	ATENCION_COMPLETADA	dra.reyes	prescription	64	OK	{"durationMs": 1533, "appointmentId": 59}	2026-11-21 08:54:14.486607-05
148	ATENCION_SOLICITADA	dra.reyes	appointment	60	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 1500, "simulateFailure": false}	2026-11-21 08:54:14.511384-05
150	ATENCION_FALLIDA	dra.reyes	appointment	60	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Insulina glargina 100 UI\\": solicitado 1, disponible 0", "durationMs": 1536}	2026-11-21 08:54:16.044181-05
151	ATENCION_COMPLETADA	dr.mendez	prescription	65	OK	{"durationMs": 1540, "appointmentId": 61}	2026-11-21 08:54:16.048884-05
152	ATENCION_SOLICITADA	dra.reyes	appointment	62	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-21 08:54:16.274238-05
153	ATENCION_SOLICITADA	dr.mendez	appointment	62	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-21 08:54:16.276932-05
154	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	67	OK	{"items": 1, "patient": "Pedro Intriago", "appointmentId": 62}	2026-11-21 08:54:18.288553-05
155	ATENCION_FALLIDA	dr.mendez	appointment	62	FALLIDO	{"code": "BUSINESS_RULE_VIOLATION", "error": "La cita #62 ya está 'completed'. Una cita solo puede atenderse una vez.", "durationMs": 2014}	2026-11-21 08:54:18.289688-05
158	ATENCION_SOLICITADA	dr.mendez	appointment	64	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 2000, "simulateFailure": false}	2026-11-21 08:54:18.331849-05
160	ATENCION_FALLIDA	dr.mendez	appointment	64	FALLIDO	{"code": "INSUFFICIENT_STOCK", "error": "Stock insuficiente de \\"Insulina glargina 100 UI\\": solicitado 1, disponible 0", "durationMs": 2014}	2026-11-21 08:54:20.344268-05
161	ATENCION_COMPLETADA	dra.reyes	prescription	68	OK	{"durationMs": 2020, "appointmentId": 63}	2026-11-21 08:54:20.349943-05
162	ATENCION_SOLICITADA	dra.reyes	appointment	6	AUTORIZADO	{"role": "DOCTOR", "items": 1, "holdMs": 0, "simulateFailure": false}	2026-11-21 08:55:32.175054-05
163	PRESCRIPCION_REGISTRADA	dra.reyes	prescription	70	OK	{"items": 1, "patient": "Ana Belén Zambrano", "appointmentId": 6}	2026-11-21 08:55:32.200852-05
164	ATENCION_COMPLETADA	dra.reyes	prescription	70	OK	{"durationMs": 64, "appointmentId": 6}	2026-11-21 08:55:32.221808-05
\.


--
-- Data for Name: departments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.departments (department_id, name) FROM stdin;
1	Medicina General
2	Cardiología
3	Pediatría
4	Endocrinología
\.


--
-- Data for Name: doctors; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.doctors (doctor_id, full_name, specialization, email, department_id, years_experience, is_active, created_at) FROM stdin;
1	Dra. Shadya Reyes	Medicina General	sreyes@meditrack.local	1	8	t	2026-11-18 10:09:06.713595-05
2	Dr. Andrés Méndez	Cardiología	amendez@meditrack.local	2	15	t	2026-11-18 10:09:06.713595-05
3	Dra. Lucía Paredes	Pediatría	lparedes@meditrack.local	3	6	t	2026-11-18 10:09:06.713595-05
4	Dr. Mateo Villacís	Endocrinología	mvillacis@meditrack.local	4	11	t	2026-11-18 10:09:06.713595-05
5	Dra. Gabriela Toapanta	Medicina General	gtoapanta@meditrack.local	1	3	t	2026-11-18 10:09:06.713595-05
\.


--
-- Data for Name: medicines; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.medicines (medicine_id, name, unit_price, stock_quantity, is_discontinued) FROM stdin;
4	Losartán 50 mg	0.40	80	f
5	Metformina 850 mg	0.30	150	f
6	Salbutamol inhalador	4.50	25	f
8	Omeprazol 20 mg	0.35	200	f
3	Amoxicilina 500 mg	0.60	78	f
1	Paracetamol 500 mg	0.15	394	f
7	Insulina glargina 100 UI	18.75	0	f
2	Ibuprofeno 400 mg	0.25	254	f
\.


--
-- Data for Name: patients; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.patients (patient_id, full_name, date_of_birth, gender, email, blood_group, is_active, created_at, updated_at) FROM stdin;
1	María Fernanda López	1990-04-12	F	mlopez@correo.local	O+	t	2026-11-18 10:09:06.721997-05	\N
2	Carlos Andrade Ruiz	1985-09-30	M	candrade@correo.local	A+	t	2026-11-18 10:09:06.721997-05	\N
3	Valentina Cedeño	2015-01-22	F	vcedeno@correo.local	B+	t	2026-11-18 10:09:06.721997-05	\N
4	José Luis Mera	1972-11-05	M	jmera@correo.local	O-	t	2026-11-18 10:09:06.721997-05	\N
5	Ana Belén Zambrano	1998-06-18	F	azambrano@correo.local	AB+	t	2026-11-18 10:09:06.721997-05	\N
6	Pedro Intriago	1960-02-14	M	pintriago@correo.local	A-	t	2026-11-18 10:09:06.721997-05	\N
7	Camila Vera Molina	2003-08-09	F	cvera@correo.local	O+	t	2026-11-18 10:09:06.721997-05	\N
8	Luis Alberto Chávez	1979-12-01	M	lchavez@correo.local	B-	t	2026-11-18 10:09:06.721997-05	\N
9	Rosa Elena Quiñónez	1995-03-21	F	rosa.quinonez@correo.local	A-	f	2026-11-18 10:25:45.607938-05	2026-11-18 10:25:52.264971-05
\.


--
-- Data for Name: prescription_medicines; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.prescription_medicines (id, prescription_id, medicine_id, dosage, frequency_per_day, duration_days, quantity) FROM stdin;
1	1	1	500 mg	3	5	15
2	2	4	50 mg	1	30	30
3	3	1	1 tableta	2	5	10
4	3	2	1 tableta	2	5	6
10	10	1	1 tableta	2	5	2
11	11	7	1 tableta	2	5	1
13	13	1	1 dosis	1	1	2
14	14	7	1 dosis	1	1	1
16	16	2	400 mg	2	2	4
19	18	1	500 mg	3	5	10
20	18	3	500 mg	3	7	21
23	20	1	1 tableta	2	5	10
24	20	2	1 tableta	2	5	6
30	27	1	1 tableta	2	5	2
31	28	7	1 tableta	2	5	1
33	30	1	500 mg	3	5	10
34	31	1	500 mg	3	5	10
35	32	1	1 tableta	2	5	10
36	32	2	1 tableta	2	5	6
42	39	1	1 tableta	2	5	2
43	40	7	1 tableta	2	5	1
45	42	1	1 dosis	1	1	2
46	43	7	1 dosis	1	1	1
48	45	2	400 mg	2	3	6
49	46	1	1 tableta	2	5	10
50	46	2	1 tableta	2	5	6
56	53	1	1 tableta	2	5	2
57	54	7	1 tableta	2	5	1
59	56	1	500 mg	3	5	10
60	56	3	500 mg	3	7	21
61	57	1	1 tableta	2	5	10
62	57	2	1 tableta	2	5	6
68	64	1	1 tableta	2	5	2
69	65	7	1 tableta	2	5	1
71	67	1	1 dosis	1	1	2
72	68	7	1 dosis	1	1	1
74	70	2	400 mg	2	3	6
\.


--
-- Data for Name: prescriptions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.prescriptions (prescription_id, appointment_id, diagnosis, notes, created_by, dispatch_status, dispatch_reference, created_at) FROM stdin;
1	1	Cefalea tensional	Reposo e hidratación	dra.reyes	ENVIADA	FR-SEED-0001	2026-11-08 09:30:00-05
2	2	Hipertensión grado 1	Control en 30 días	dr.mendez	ENVIADA	FR-SEED-0002	2026-11-11 11:00:00-05
3	11	Lumbalgia aguda	Generado por el escenario de demostración	dra.reyes	ENVIADA	FR-MWM9BOKJ-1	2026-11-18 10:09:22.285916-05
10	16	Diagnóstico de demostración	Generado por el escenario de demostración	dra.reyes	ENVIADA	FR-MWM9BPVL-2	2026-11-18 10:09:22.4891-05
11	18	Diabetes tipo 1	Generado por el escenario de demostración	dr.mendez	ENVIADA	FR-MWM9BR32-3	2026-11-18 10:09:24.073788-05
13	19	Prueba concurrente	\N	dra.reyes	ENVIADA	FR-MWM9BWU6-4	2026-11-18 10:09:31.020747-05
14	20	Diabetes tipo 1	\N	dra.reyes	ENVIADA	FR-MWM9BYGB-5	2026-11-18 10:09:33.120027-05
16	22	Lumbalgia	\N	dra.reyes	ENVIADA	FR-MWM9DV2F-1	2026-11-18 10:10:46.952283-05
18	24	Faringoamigdalitis bacteriana	Control en 7 días	dra.reyes	ENVIADA	FR-MWM9WTY5-2	2026-11-18 10:25:49.062466-05
20	26	Lumbalgia aguda	Generado por el escenario de demostración	dra.reyes	ENVIADA	FR-MWM9WYBA-3	2026-11-18 10:25:54.730674-05
27	31	Diagnóstico de demostración	Generado por el escenario de demostración	dra.reyes	ENVIADA	FR-MWM9X1JH-4	2026-11-18 10:25:56.900779-05
28	32	Diabetes tipo 1	Generado por el escenario de demostración	dra.reyes	ENVIADA	FR-MWM9X3MX-5	2026-11-18 10:25:59.62496-05
30	7	Arritmia sinusal	Control en 7 días	dra.reyes	ENVIADA	FR-MWM9XS35-6	2026-11-18 10:26:27.291737-05
31	8	Arritmia sinusal	Control en 7 días	dra.reyes	ENVIADA	FR-MWM9ZFB1-8	2026-11-18 10:27:44.047966-05
32	34	Lumbalgia aguda	Generado por el escenario de demostración	dra.reyes	ENVIADA	FR-MWMA0SED-9	2026-11-18 10:28:53.676863-05
39	39	Diagnóstico de demostración	Generado por el escenario de demostración	dra.reyes	ENVIADA	FR-MWMA0TN9-10	2026-11-18 10:28:53.78894-05
40	41	Diabetes tipo 1	Generado por el escenario de demostración	dr.mendez	ENVIADA	FR-MWMA0UTU-11	2026-11-18 10:28:55.340937-05
42	42	Prueba concurrente	\N	dra.reyes	ENVIADA	FR-MWMA0WJ3-12	2026-11-18 10:28:57.036084-05
43	43	Diabetes tipo 1	\N	dra.reyes	ENVIADA	FR-MWMA0Y5B-13	2026-11-18 10:28:59.136839-05
45	10	Contractura muscular	Reposo relativo	dra.reyes	ENVIADA	FR-MWMA2R9N-1	2026-11-18 10:30:10.332201-05
46	45	Lumbalgia aguda	Generado por el escenario de demostración	dra.reyes	ENVIADA	FR-MWMAD5GC-2	2026-11-18 10:38:30.446696-05
53	50	Diagnóstico de demostración	Generado por el escenario de demostración	dra.reyes	ENVIADA	FR-MWMAD6PR-3	2026-11-18 10:38:30.602772-05
54	52	Diabetes tipo 1	Generado por el escenario de demostración	dr.mendez	ENVIADA	FR-MWMAD7W7-4	2026-11-18 10:38:32.144828-05
56	53	Faringoamigdalitis bacteriana	Control en 7 días	dra.reyes	ENVIADA	FR-MWQGY0HX-1	2026-11-21 08:53:46.134947-05
57	54	Lumbalgia aguda	Generado por el escenario de demostración	dra.reyes	ENVIADA	FR-MWQGYL0U-2	2026-11-21 08:54:12.815325-05
64	59	Diagnóstico de demostración	Generado por el escenario de demostración	dra.reyes	ENVIADA	FR-MWQGYMAA-3	2026-11-21 08:54:12.956616-05
65	61	Diabetes tipo 1	Generado por el escenario de demostración	dr.mendez	ENVIADA	FR-MWQGYNHQ-4	2026-11-21 08:54:14.510934-05
67	62	Prueba concurrente	\N	dra.reyes	ENVIADA	FR-MWQGYP85-5	2026-11-21 08:54:16.276565-05
68	63	Diabetes tipo 1	\N	dra.reyes	ENVIADA	FR-MWQGYQT5-6	2026-11-21 08:54:18.333739-05
70	6	Contractura muscular	Reposo relativo	dra.reyes	ENVIADA	FR-MWQH0MLL-1	2026-11-21 08:55:32.181236-05
\.


--
-- Name: appointments_appointment_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.appointments_appointment_id_seq', 64, true);


--
-- Name: audit_log_audit_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.audit_log_audit_id_seq', 164, true);


--
-- Name: departments_department_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.departments_department_id_seq', 4, true);


--
-- Name: doctors_doctor_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.doctors_doctor_id_seq', 5, true);


--
-- Name: medicines_medicine_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.medicines_medicine_id_seq', 8, true);


--
-- Name: patients_patient_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.patients_patient_id_seq', 9, true);


--
-- Name: prescription_medicines_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.prescription_medicines_id_seq', 74, true);


--
-- Name: prescriptions_prescription_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.prescriptions_prescription_id_seq', 70, true);


--
-- Name: app_users app_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_pkey PRIMARY KEY (username);


--
-- Name: appointments appointments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_pkey PRIMARY KEY (appointment_id);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (audit_id);


--
-- Name: departments departments_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_name_key UNIQUE (name);


--
-- Name: departments departments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departments
    ADD CONSTRAINT departments_pkey PRIMARY KEY (department_id);


--
-- Name: doctors doctors_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.doctors
    ADD CONSTRAINT doctors_email_key UNIQUE (email);


--
-- Name: doctors doctors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.doctors
    ADD CONSTRAINT doctors_pkey PRIMARY KEY (doctor_id);


--
-- Name: medicines medicines_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.medicines
    ADD CONSTRAINT medicines_name_key UNIQUE (name);


--
-- Name: medicines medicines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.medicines
    ADD CONSTRAINT medicines_pkey PRIMARY KEY (medicine_id);


--
-- Name: patients patients_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patients
    ADD CONSTRAINT patients_email_key UNIQUE (email);


--
-- Name: patients patients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patients
    ADD CONSTRAINT patients_pkey PRIMARY KEY (patient_id);


--
-- Name: prescription_medicines prescription_medicines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prescription_medicines
    ADD CONSTRAINT prescription_medicines_pkey PRIMARY KEY (id);


--
-- Name: prescriptions prescriptions_appointment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prescriptions
    ADD CONSTRAINT prescriptions_appointment_id_key UNIQUE (appointment_id);


--
-- Name: prescriptions prescriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prescriptions
    ADD CONSTRAINT prescriptions_pkey PRIMARY KEY (prescription_id);


--
-- Name: appointments uq_doctor_slot; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT uq_doctor_slot UNIQUE (doctor_id, appointment_date, appointment_time);


--
-- Name: prescription_medicines uq_prescription_medicine; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prescription_medicines
    ADD CONSTRAINT uq_prescription_medicine UNIQUE (prescription_id, medicine_id);


--
-- Name: idx_appointments_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointments_patient ON public.appointments USING btree (patient_id);


--
-- Name: idx_appointments_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_appointments_status ON public.appointments USING btree (status);


--
-- Name: idx_audit_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_created ON public.audit_log USING btree (created_at DESC);


--
-- Name: app_users app_users_doctor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_doctor_id_fkey FOREIGN KEY (doctor_id) REFERENCES public.doctors(doctor_id);


--
-- Name: appointments appointments_doctor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_doctor_id_fkey FOREIGN KEY (doctor_id) REFERENCES public.doctors(doctor_id);


--
-- Name: appointments appointments_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.patients(patient_id);


--
-- Name: doctors doctors_department_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.doctors
    ADD CONSTRAINT doctors_department_id_fkey FOREIGN KEY (department_id) REFERENCES public.departments(department_id);


--
-- Name: prescription_medicines prescription_medicines_medicine_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prescription_medicines
    ADD CONSTRAINT prescription_medicines_medicine_id_fkey FOREIGN KEY (medicine_id) REFERENCES public.medicines(medicine_id);


--
-- Name: prescription_medicines prescription_medicines_prescription_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prescription_medicines
    ADD CONSTRAINT prescription_medicines_prescription_id_fkey FOREIGN KEY (prescription_id) REFERENCES public.prescriptions(prescription_id) ON DELETE CASCADE;


--
-- Name: prescriptions prescriptions_appointment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.prescriptions
    ADD CONSTRAINT prescriptions_appointment_id_fkey FOREIGN KEY (appointment_id) REFERENCES public.appointments(appointment_id);


--
-- PostgreSQL database dump complete
--

\unrestrict UQYU4DX0fJwZbubBde5Z7JoApghDEIYrXUEODjoDeGVYMzh6UWmmpKpMUDg05y4

