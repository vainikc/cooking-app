// Hand-off between the Live kitchen camera screen and the suggestions screen.
export type PantryPhoto = { uri: string };
let photos: PantryPhoto[] = [];
export const pantrySession = {
  set(p: PantryPhoto[]) {
    photos = p;
  },
  get() {
    return photos;
  },
};
