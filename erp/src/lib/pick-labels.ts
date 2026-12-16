export const pickStatus = {
  OSNUTEK: 'Osnutek', PRIPRAVLJENO: 'Pripravljeno', POLNJENJE: 'V polnjenju',
  VRACILO: 'Čaka vračilo', ZAKLJUCENO: 'Zaključeno'
};

export const pickDate = (day: string) => day.split('-').reverse().join('.');
