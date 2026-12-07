import { Equals } from "class-validator";
export class ConfirmActionDto {
  @Equals(true) confirm!: boolean;
}
