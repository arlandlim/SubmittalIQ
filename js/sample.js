/* SubmittalIQ — built-in "Sample Project – My Project" so the app works on first open.
   All wording below is invented sample text for demonstration only. */
(function () {
  const GC = [
`SAMPLE GENERAL CONDITIONS OF CONTRACT
Clause 1 General Provisions
1.1 Definitions
In the Contract the following words and expressions shall have the meanings stated here.
"Contractor's Documents" means the calculations, drawings, manuals, models and other documents of a technical nature supplied by the Contractor under the Contract.
"Engineer" means the person appointed by the Employer to act as the Engineer for the purposes of the Contract.
"Taking-Over Certificate" means the certificate issued by the Engineer under Clause 10.1 confirming the Works are complete except for minor outstanding work.
"Tests on Completion" means the tests specified in the Contract which are carried out before the Works are taken over.
1.5 Priority of Documents
The documents forming the Contract are to be taken as mutually explanatory. If there is an ambiguity or discrepancy, the documents shall have priority in the following order: (a) the Contract Agreement, (b) the Particular Conditions, (c) these General Conditions, (d) the Specification, (e) the Drawings, (f) any other documents forming part of the Contract.`,
`Clause 3 The Engineer
3.1 Engineer's Duties and Authority
The Engineer shall carry out the duties assigned in the Contract. The Engineer has no authority to amend the Contract or to relieve either Party of any duty or obligation under the Contract.
3.5 Review of Contractor's Documents
The Engineer shall review each Contractor's Document within a review period not exceeding 21 days from receipt. The Engineer may return a document with one of the following status codes: Code A - approved; Code B - approved with comments, which shall be incorporated; Code C - revise and resubmit; Code D - rejected. A review by the Engineer shall not relieve the Contractor of any obligation under the Contract.
Clause 4 The Contractor
4.1 Contractor's General Obligations
The Contractor shall design (to the extent specified), execute and complete the Works in accordance with the Contract and shall remedy any defects in the Works.`,
`4.4 Contractor's Documents
4.4.1 Preparation and Submission
The Contractor shall prepare all Contractor's Documents in the language for communications and shall submit them to the Engineer for review in accordance with Sub-Clause 3.5.
4.4.2 As-Built Records
The Contractor shall prepare and keep up to date a complete set of as-built records of the execution of the Works, showing the exact as-built locations, sizes and details of the work as executed. These records shall be submitted to the Engineer before the commencement of the Tests on Completion.
4.4.3 Operation and Maintenance Manuals
Prior to commencement of the Tests on Completion, the Contractor shall submit to the Engineer provisional operation and maintenance manuals in sufficient detail for the Employer to operate, maintain, dismantle, reassemble, adjust and repair the Plant. The Works shall not be considered complete for the purposes of taking over under Sub-Clause 10.1 until final operation and maintenance manuals have been submitted to the Engineer.`,
`Clause 7 Plant, Materials and Workmanship
7.1 Manner of Execution
The Contractor shall carry out the manufacture of Plant and the execution of the Works in the manner specified in the Contract, in a proper workmanlike and careful manner, and with properly equipped facilities.
7.2 Samples
The Contractor shall submit samples of Materials and relevant information to the Engineer for review before using such Materials in the Works, as stated in the Specification.
Clause 10 Employer's Taking Over
10.1 Taking Over of the Works
The Works shall be taken over by the Employer when they have been completed in accordance with the Contract, including the matters described in Sub-Clause 4.4.3, and a Taking-Over Certificate has been issued or is deemed to have been issued.
Clause 11 Defects after Taking Over
11.1 Completion of Outstanding Work and Remedying Defects
The Contractor shall complete any work which is outstanding on the date stated in the Taking-Over Certificate within the time instructed by the Engineer, and shall execute all work required to remedy defects notified during the Defects Notification Period.`
  ];

  const PC = [
`SAMPLE PARTICULAR CONDITIONS
The following Particular Conditions amend and supplement the General Conditions. Where a Sub-Clause is not mentioned, the General Conditions apply.
Clause 1 General Provisions
1.5 Priority of Documents
Delete the order of priority in the General Conditions and substitute: (a) the Contract Agreement, (b) the Letter of Acceptance, (c) these Particular Conditions, (d) the General Conditions, (e) the Employer's Requirements and Specification, (f) the Drawings, (g) the Contractor's Proposal.
Clause 3 The Engineer
3.5 Review of Contractor's Documents
Replace "21 days" with "14 days". Each resubmission shall be accompanied by a response sheet stating how every previous comment has been addressed.`,
`Clause 4 The Contractor
4.4.3 Operation and Maintenance Manuals
Add at the end of the Sub-Clause: Draft operation and maintenance manuals shall be submitted not later than 60 days before the start of the Tests on Completion. Final manuals shall be submitted within 28 days of receipt of the Engineer's comments, in two hard copies and one searchable electronic copy, and shall include the as-built drawings, test certificates and warranty certificates for each item of Plant.
Clause 10 Employer's Taking Over
10.1 Taking Over of the Works
Add: The Engineer shall not issue the Taking-Over Certificate until the final operation and maintenance manuals and the as-built records under Sub-Clause 4.4.2 have been received and accepted with status Code A or Code B.`
  ];

  const SPEC_CH = [
`SECTION 23 64 26 - WATER-COOLED CHILLERS (SAMPLE)
PART 1 GENERAL
1.1 SUMMARY
A. This Section includes packaged water-cooled electric chillers, controls and accessories.
1.4 ACTION SUBMITTALS
A. Product data for each chiller, including rated capacity, efficiency, refrigerant type and charge, and sound data.
B. Shop drawings showing dimensions, weights, required clearances and field connections.
C. Wiring diagrams for power, signal and control wiring.`,
`1.6 CLOSEOUT SUBMITTALS
A. Submit operation and maintenance data in accordance with Section 01 78 23.
B. Operation and maintenance manuals shall include manufacturer's start-up procedures, refrigerant handling records, control sequences, and a preventive maintenance schedule for each chiller unit.
C. Provide wiring diagrams specific to the installed units; generic catalogue diagrams are not acceptable.
1.7 WARRANTY
A. Manufacturer's warranty for compressors: five years from the date of the Taking-Over Certificate.
PART 2 PRODUCTS
2.1 PERFORMANCE
A. Capacity and efficiency shall be as scheduled on the Drawings and in the approved equipment schedule.
PART 3 EXECUTION
3.3 START-UP SERVICE
A. Engage a factory-authorised service representative to perform start-up and to train the Employer's personnel.`
  ];

  const SPEC_OM = [
`SECTION 01 78 23 - OPERATION AND MAINTENANCE DATA (SAMPLE)
PART 1 GENERAL
1.3 SUBMITTAL TIMING
A. Submit a draft of each manual for review at least 60 days before Tests on Completion. Refer to Clause 4.4.3 of the Conditions of Contract.
1.4 FORMAT
A. Provide manuals as searchable PDF files with bookmarks for each chapter, and in hard copy binders when required by the Particular Conditions.
1.5 MAINTENANCE MANUAL CONTENT
A. Include a preventive maintenance schedule listing each task, its frequency and the spare parts and tools required.
B. Include a list of spare parts with part numbers and the name and contact details of the local supplier.`
  ];


  const SUB = [
`SUBMITTAL SUB-MEP-001 REV 0 (SAMPLE)
OPERATION AND MAINTENANCE MANUAL - WATER-COOLED CHILLERS CH-01 TO CH-04
Contractor: Sample Contractor Co.
1 Introduction
This manual covers the four water-cooled chillers CH-01 to CH-04 installed in the basement plant room. It is submitted as a single PDF file.
2 Equipment Data
Each chiller has a rated cooling capacity of 1,250 kW. Refrigerant type R-134a, factory charge 410 kg per unit. Sound pressure level 82 dB(A) at 1 m.`,
`3 Start-up Procedure
3.1 Confirm chilled water and condenser water flow is established and the flow switches are proven.
3.2 Energise the control panel and allow the oil heater to run for 12 hours before starting the compressor.
3.3 Start the chiller from the control panel and record operating pressures and temperatures on the start-up log.
4 Control Sequence
Lead and lag chillers rotate weekly based on run hours. On a fault, the standby chiller starts automatically and an alarm is sent to the BMS.`,
`5 Wiring Diagrams
Typical wiring diagrams for the chiller series are included as manufacturer catalogue sheets, Figures 5-1 to 5-6.
6 Spare Parts
A recommended spare parts list with part numbers is attached, together with the contact details of the local supplier.
7 Warranty
The manufacturer provides a warranty of two years for the complete unit from the date of commissioning.`
  ];

  function pagesOf(arr, startPage) { return arr.map((t, i) => ({ page: (startPage || 1) + i, text: t })); }

  window.SampleProject = {
    name: 'Sample Project – My Project',
    docs: [
      { name: 'Sample General Conditions.pdf', type: 'General Conditions', short: 'GC', pages: pagesOf(GC, 1) },
      { name: 'Sample Particular Conditions.pdf', type: 'Particular Conditions', short: 'PC', pages: pagesOf(PC, 1) },
      { name: 'Sample Spec 23 64 26 Chillers.docx', type: 'Specification', short: 'Spec 23 64 26', pages: pagesOf(SPEC_CH, 12) },
      { name: 'Sample Spec 01 78 23 O&M Data.pdf', type: 'Specification', short: 'Spec 01 78 23', pages: pagesOf(SPEC_OM, 4) },
      { name: 'SUB-MEP-001 Chiller O&M Manual (sample submittal).pdf', type: 'Submittal', short: 'SUB-MEP-001', pages: pagesOf(SUB, 1), submittal: { ref: 'SUB-MEP-001', title: 'Chiller O&M Manual', rev: '0', type: 'O&M manual', discipline: 'MEP — HVAC', contractor: 'Sample Contractor Co.' } }
    ],
    questions: [
      'Who reviews the O&M manuals, and can Taking-Over happen before they are submitted?',
      'What is the review period for Contractor\'s Documents?',
      'What must the chiller O&M manual contain?',
      'Which document prevails if the Specification conflicts with the Particular Conditions?'
    ]
  };
})();
