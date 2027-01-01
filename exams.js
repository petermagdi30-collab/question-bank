// Exam dates from Pearson's final timetables (qualifications.pearson.com, read 1 January 2027):
// International GCSE summer 2027 and November 2027; International AS/A Level January, summer and October 2027.
// A session without dates is not published yet. Add its dates here when it is: [date, part of the day].
const M = "morning", A = "afternoon";
export const SESSIONS = {
  OL: { "2027-06": ["May/June 2027", { "1H": ["2027-05-14", M], "2H": ["2027-05-27", M] }], "2027-11": ["November 2027", { "1H": ["2027-11-03", M], "2H": ["2027-11-05", M] }], "2028-06": ["May/June 2028", {}] },
  AS: {
    "2027-01": ["January 2027", { P1: ["2027-01-08", M], S1: ["2027-01-12", A], P2: ["2027-01-13", A], M1: ["2027-01-14", M] }],
    "2027-06": ["May/June 2027", { P1: ["2027-05-06", A], S1: ["2027-05-07", A], P2: ["2027-05-11", A], M1: ["2027-05-13", A] }],
    "2027-10": ["October 2027", { P1: ["2027-10-11", M], M1: ["2027-10-13", A], P2: ["2027-10-15", M], S1: ["2027-10-19", M] }],
    "2028-01": ["January 2028", {}], "2028-06": ["May/June 2028", {}],
  },
};
export const sessions = (u) => SESSIONS[/^\dH$/.test(u) ? "OL" : "AS"];
const noon = (d) => new Date(d + "T12:00:00");
// the exams still to come, nearest first: { u, label, date, part, days }; date is missing when Pearson has not published it
export function coming(exams, units, today) {
  return units.filter((u) => sessions(u)[exams?.[u]]).map((u) => { const [label, d] = sessions(u)[exams[u]], x = d[u]; return { u, label, s: exams[u], date: x?.[0], part: x?.[1], days: x ? Math.round((noon(x[0]) - noon(today)) / 864e5) : null }; })
    .filter((x) => x.days === null || x.days >= 0).sort((a, b) => (a.date || a.s + "-99").localeCompare(b.date || b.s + "-99"));
}
// sessions a teacher can still choose: those not over, and the one already chosen
export const open = (u, today, has) => Object.entries(sessions(u)).filter(([k, [, d]]) => k === has || !d[u] || d[u][0] >= today);
