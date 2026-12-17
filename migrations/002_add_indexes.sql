-- Індекс для швидкої фільтрації журналу по армії та часовому інтервалу (вкладка Battles)
CREATE INDEX idx_battles_army_started_at
    ON battles (army_id, started_at DESC)
    WHERE deleted_at IS NULL;

-- Індекс для аналітики по провінціях і типах місцевості
CREATE INDEX idx_battles_province_outcome
    ON battles (province_id, outcome)
    WHERE deleted_at IS NULL;

-- Індекс для агрегацій вкладки Equipment (пошук втрат за типом техніки, стороною та причиною)
CREATE INDEX idx_losses_equipment_side_reason
    ON battle_equipment_losses (equipment_id, side, loss_reason);

-- Індекс для швидкого підтягування втрат конкретної битви
CREATE INDEX idx_losses_battle_id
    ON battle_equipment_losses (battle_id);

-- Індекс для аналітики ефективності шаблонів дивізій (вкладка Templates)
CREATE INDEX idx_btp_template_id
    ON battle_template_participation (template_id);
