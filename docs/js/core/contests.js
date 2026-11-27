// The 11 contests, in the order of the organisers' Area calculation sheet.
// This order is used for the attendance export and for public tables.
// Everything here is published information; nothing about bands belongs here.

export const SECTIONS = ['Championship', '1st', '2nd', '3rd', '4th', 'Youth', 'University', 'Unregistered'];

const ALL = SECTIONS;

export const CONTESTS = [
  { id: 'delph', name: 'Delph', eligibleSections: ALL },
  { id: 'denshaw', name: 'Denshaw', eligibleSections: ALL },
  { id: 'diggle', name: 'Diggle', eligibleSections: ALL },
  { id: 'dobcross', name: 'Dobcross', eligibleSections: ALL },
  { id: 'friezland', name: 'Friezland', eligibleSections: ['3rd', '4th', 'Youth', 'University', 'Unregistered'] },
  { id: 'greenfield', name: 'Greenfield', eligibleSections: ALL },
  { id: 'grotton', name: 'Grotton', eligibleSections: ALL },
  { id: 'lees', name: 'Lees & Springhead', eligibleSections: ALL },
  { id: 'lydgate', name: 'Lydgate', eligibleSections: ALL },
  { id: 'scouthead', name: 'Scouthead & Austerlands', eligibleSections: ALL },
  { id: 'uppermill', name: 'Uppermill', eligibleSections: ALL },
];

export const CONTEST_IDS = CONTESTS.map((c) => c.id);
