const doctorsBySpecialty = {
  'General Physician': ['Dr. Sara Ahmed'],
  ENT: ['Dr. Raj Khan'],
  Dentist: ['Dr. Lina Haddad'],
  Cardiologist: ['Dr. Omar Mehta']
};

// Bootstrap icon name and colour class for each specialty.
const specialtyIcons = {
  'General Physician': ['clipboard2-pulse', 'icon-blue'],
  ENT: ['ear', 'icon-teal'],
  Dentist: ['emoji-smile', 'icon-coral'],
  Cardiologist: ['heart-pulse', 'icon-lilac']
};

function initials(doctor) {
  return doctor.replace(/^Dr\. /, '').split(' ').map(word => word[0]).join('');
}

module.exports = { doctorsBySpecialty, specialtyIcons, initials };
